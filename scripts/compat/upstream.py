"""Report upstream changes for review. No upstream code is executed."""
import argparse
import difflib
import json
from pathlib import Path
import re
import subprocess

from matrix import CATALOG

UPSTREAM = 'https://github.com/SagerNet/sing-box.git'
TAG = re.compile(r'v1\.(\d+)\.(\d+)(?:-(alpha|beta|rc)\.(\d+))?')
FILES = ['docs/schema.json', 'docs/deprecated.md', 'experimental/deprecated/constants.go',
         'option/rule_action.go']
# Upstream moved its documentation out of the source repository in 1.15.0-beta.2.
# The new repository has no release tags, so it cannot be compared per version.
# constants.go still covers the deprecations themselves.
MOVED = {'docs/deprecated.md':
         'https://github.com/SagerNet/sing-box.sagernet.org/commits/main/content/docs/deprecated.mdx'}


def order(tag):
    minor, patch, channel, number = TAG.fullmatch(tag).groups()
    return int(minor), int(patch), ['alpha', 'beta', 'rc', None].index(channel), int(number or 0)


def parse_tags(text):
    tags = {}
    for line in text.splitlines():
        sha, ref = line.split()
        tag = ref.removeprefix('refs/tags/').removesuffix('^{}')
        if TAG.fullmatch(tag) and order(tag)[0] >= 14 and re.fullmatch('[a-f0-9]{40}', sha):
            if tag not in tags or ref.endswith('^{}'):
                tags[tag] = sha
    return tags


def pending(tags, pins):
    stable = [v for v in pins if '-' not in v]
    for tag in sorted(tags, key=order):
        if tag in pins:
            if tags[tag] != pins[tag]:
                raise ValueError(f'Upstream tag moved: {tag}')
            continue
        # A newer minor cannot supersede a backport. Compare a stable
        # release to stable pins only, and suppress old previews once
        # that patch has shipped.
        minor = order(tag)[0]
        eligible = pins if '-' in tag else stable
        line = [v for v in eligible if order(v)[0] == minor]
        if line:
            baseline = max(line, key=order)
            if order(tag) <= order(baseline):
                continue
        else:
            earlier = [v for v in stable if order(v)[0] < minor]
            if not earlier:
                raise ValueError(f'No reviewed baseline for {tag}')
            baseline = max(earlier, key=order)
        yield baseline, tag


def read(repo, commit, path):
    """Return a file at a commit, or None if that commit does not contain it."""
    if repo:
        git = ['git', '-C', repo]
        if not subprocess.check_output([*git, 'ls-tree', commit, '--', path], text=True):
            return None
        return subprocess.check_output([*git, 'show', f'{commit}:{path}'], text=True)
    # Read the status itself: curl's exit code for a 404 differs between versions.
    url = f'https://raw.githubusercontent.com/SagerNet/sing-box/{commit}/{path}'
    body, status = subprocess.check_output(
        ['curl', '-sSL', '--proto', '=https', '--retry', '3', '--max-time', '60',
         '-w', '\n%{http_code}', url], text=True).rsplit('\n', 1)
    if status == '404':
        return None
    if status != '200':
        raise ValueError(f'HTTP {status} for {url}')
    return body


def compare(repo, source, target):
    """Return the diffs by path, and the moved files that the target lacks."""
    changes, missing = {}, []
    for path in FILES:
        old, new = (read(repo, sha, path) for sha in [source, target])
        if None in (old, new) and path not in MOVED:
            raise ValueError(f'{path} is missing between {source} and {target}')
        if new is None:
            missing.append(path)
        old, new = old or '', new or ''
        if path.endswith('.json'):
            old, new = (json.dumps(json.loads(s), indent=2, sort_keys=True) for s in [old, new])
        if old != new:
            changes[path] = '\n'.join(difflib.unified_diff(
                old.splitlines(), new.splitlines(), f'{source}/{path}', f'{target}/{path}', lineterm=''))
    return changes, missing


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--repo', type=Path)
    parser.add_argument('--base')
    parser.add_argument('--target')
    parser.add_argument('--output', type=Path, required=True)
    args = parser.parse_args()
    pins = {'v' + r['version']: r['commit'] for r in json.loads(CATALOG.read_text())}
    tags = parse_tags(subprocess.check_output(
        ['git', 'ls-remote', '--tags', args.repo or UPSTREAM, 'refs/tags/v1.*'], text=True))
    if args.base or args.target:
        if args.base not in tags or args.target not in tags:
            parser.error('Supply two existing tags from v1.14 onwards')
        pairs = [(args.base, args.target)]
    else:
        if not tags or (not args.repo and not pins.keys() <= tags.keys()):
            raise ValueError('Incomplete upstream tag inventory')
        pairs = list(pending(tags, pins))
    args.output.mkdir(parents=True, exist_ok=True)
    lines = ['# Upstream compatibility review', '', f'{len(pairs)} comparisons requested.']
    for base, target in pairs:
        before = tags.get(base, pins.get(base))
        after = tags[target]
        print(f'::warning::Review {target} ({after}) before enabling any additional operations.')
        changes, missing = compare(args.repo, before, after)
        name = f'{base}..{target}.diff'
        (args.output / name).write_text('\n'.join(changes.values()))
        lines.extend(['', f'## {base} → {target}', f'{before} → {after}', '',
                      ', '.join(changes) or 'No tracked file changed. Runtime review still required.'])
        lines.extend(f'\n{path} is no longer in the source repository. Review {MOVED[path]}'
                     for path in missing)
    (args.output / 'summary.md').write_text('\n'.join(lines) + '\n')
    print('\n'.join(lines))


if __name__ == '__main__':
    main()
