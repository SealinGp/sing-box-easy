"""Run trusted Linux release fixtures in disposable, networkless Podman containers."""
import argparse
import concurrent.futures
import contextlib
import datetime
import hashlib
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import tarfile
import tempfile

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
CATALOG = ROOT / 'app/pkg/compatibility/releases.json'
DEBIAN = 'docker.io/library/debian:bookworm-slim'
OPENWRT = {
    'amd64': ('x86/64', 'e7f8ab84eef55c7eb23492de7b0517dbc23fbedaa4abbb680fe64720c309dc03'),
    'arm64': ('armsr/armv8', 'b9e784570872f0c3875d75c54eba842fa6f8a9fb2503897080db240fff6431a3'),
}


def pod(*args, output=False):
    result = subprocess.run(['podman', *args], check=True, text=True,
                            stdout=subprocess.PIPE if output else None)
    if output:
        return result.stdout.strip()


def verified(path, url, expected):
    if not path.exists():
        part = path.with_suffix('.partial')
        subprocess.run(['curl', '--proto', '=https', '-fsSL', '--retry', '3',
                        '--max-time', '180', url, '-o', part], check=True)
        part.replace(path)
    if hashlib.sha256(path.read_bytes()).hexdigest() != expected:
        raise ValueError(f'Digest mismatch for {path.name}')


def extract(row, arch, cache, dest):
    version = row['version']
    if not re.fullmatch(r'1\.\d+\.\d+(?:-[a-z]+\.\d+)?', version):
        raise ValueError(version)
    name = f'sing-box-{version}-linux-{arch}'
    path = cache / (name + '.tar.gz')
    url = f'https://github.com/SagerNet/sing-box/releases/download/v{version}/{path.name}'
    verified(path, url, row['archives'][arch])
    with tarfile.open(path) as archive:
        entry = archive.getmember(name + '/sing-box')
        if not entry.isfile():
            raise ValueError('Unexpected archive layout')
        target = dest / ('sing-box-' + version)
        with archive.extractfile(entry) as src, target.open('wb') as dst:
            shutil.copyfileobj(src, dst)
        target.chmod(0o755)


@contextlib.contextmanager
def container(*command):
    # No host directories, PID sharing, privileged mode or upstream connectivity.
    cid = pod('run', '-d', '--network=none', '--pid=private', *command, output=True)
    try:
        pod('exec', cid, 'mkdir', '-p', '/qa')
        yield cid
    finally:
        pod('rm', '-f', cid)


def run_tests(cid, output, name, pattern, *variables):
    log = output / (name + '.log')
    args = ['exec', '-e', 'SBE_ISOLATED_PROCESS_TEST=1', '-e', 'SBE_TEST_CORE_DIR=/qa']
    for value in variables:
        args.extend(['-e', value])
    with log.open('w') as stream:
        result = subprocess.run(['podman', *args, cid, '/qa/changes.test', '-test.v',
                                 '-test.timeout=8m', '-test.run', pattern],
                                stdout=stream, stderr=subprocess.STDOUT)
    text = log.read_text()
    results = [line for line in text.splitlines() if re.search(r'--- (PASS|FAIL|SKIP):', line)]
    for line in results:
        print(name, line, flush=True)
    if result.returncode or not results or any('SKIP:' in line for line in results):
        print(text[-2400:])
        raise RuntimeError(f'Incomplete {name} matrix. See {log}')


def manager(kind, arch, cache, work, latest, output):
    if kind == 'systemd':
        image = 'localhost/sbe-systemd-fixture:bookworm'
        pod('build', '-f', HERE / 'Containerfile', '-t', image, HERE)
        command = ['--systemd=always', image]
    else:
        target, digest = OPENWRT[arch]
        path = cache / f'openwrt-{arch}.tar.gz'
        url = (f'https://downloads.openwrt.org/releases/24.10.4/targets/{target}/'
               f'openwrt-24.10.4-{target.replace("/", "-")}-rootfs.tar.gz')
        verified(path, url, digest)
        image = pod('import', path, output=True).splitlines()[-1]
        command = [image, '/bin/sh', '-ec',
                   'mkdir -p /var/run /var/lock; ubusd & sleep 1; procd -S & sleep 900']
    with contextlib.ExitStack() as cleanup:
        if kind == 'procd':
            cleanup.callback(pod, 'rmi', image)
        cid = cleanup.enter_context(container(*command))
        pod('cp', work / 'changes.test', f'{cid}:/qa/')
        pod('cp', work / ('sing-box-' + latest), f'{cid}:/qa/sing-box')
        if kind == 'procd':
            pod('cp', HERE / 'sing-box.init', f'{cid}:/etc/init.d/sing-box')
            pod('exec', cid, 'chmod', '+x', '/etc/init.d/sing-box')
            pod('exec', cid, 'ubus', '-t', '12', 'wait_for', 'service')
        else:
            pod('exec', cid, 'systemctl', 'is-system-running', '--wait', output=True)
        run_tests(cid, output, kind, '^TestIsolatedManager$', 'SBE_TEST_MANAGER=' + kind)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--full', action='store_true')
    parser.add_argument('--cache', type=Path)
    parser.add_argument('--output', type=Path, required=True)
    parser.add_argument('--suite', choices=['process', 'advisory', 'systemd', 'procd', 'all'], default='all')
    args = parser.parse_args()
    arch = pod('info', '--format', '{{.Host.Arch}}', output=True)
    if arch not in OPENWRT:
        parser.error(f'Unsupported architecture {arch}')
    catalog = json.loads(CATALOG.read_text())
    latest = [r['version'] for r in catalog if not r['advisory']][-1]
    process = args.suite in ('process', 'advisory', 'all')
    advisory = args.suite == 'advisory'
    rows = [r for r in catalog if (process and (args.full or r['boundary'])
                                 and (args.suite == 'all' or advisory == r['advisory']))
            or (not process and r['version'] == latest)]
    args.output.mkdir(parents=True, exist_ok=True)
    report = dict(arch=arch, started=datetime.datetime.now(datetime.timezone.utc).isoformat(),
                  suite=args.suite, releases=rows)
    (args.output / 'matrix.json').write_text(json.dumps(report, indent=2))
    with tempfile.TemporaryDirectory() as temp:
        work = Path(temp)
        cache = args.cache or work
        cache.mkdir(parents=True, exist_ok=True)
        subprocess.run(['go', 'test', '-c', '-o', work / 'changes.test', './app/pkg/changes'],
                       cwd=ROOT, check=True, env=dict(os.environ, GOOS='linux', GOARCH=arch, CGO_ENABLED='0'))
        with concurrent.futures.ThreadPoolExecutor(4) as pool:
            if args.suite != 'procd':
                list(pool.map(lambda row: extract(row, arch, cache, work), rows))
        if process:
            with container(DEBIAN, 'sleep', '900') as cid:
                for path in work.iterdir():
                    if path.name == 'changes.test' or re.fullmatch(r'sing-box-[\d.]+(?:-[a-z]+\.\d+)?', path.name):
                        pod('cp', path, f'{cid}:/qa/')
                pattern = '^TestRelease(Downloads|Capabilities)$' if advisory else '^TestRelease'
                run_tests(cid, args.output, args.suite, pattern, f'SBE_TEST_FULL={int(args.full)}',
                          'SBE_TEST_CHANNEL=' + args.suite)
        for kind in ['systemd', 'procd']:
            if args.suite in ('all', kind):
                if kind == 'procd':
                    extract(next(r for r in rows if r['version'] == latest), arch + '-musl', cache, work)
                manager(kind, arch, cache, work, latest, args.output)


if __name__ == '__main__':
    main()
