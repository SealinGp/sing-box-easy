import json
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import patch

import matrix
import upstream


class CompatibilityTests(unittest.TestCase):
    def test_inventory(self):
        rows = json.loads(matrix.CATALOG.read_text())
        versions = ['v' + row['version'] for row in rows]
        self.assertEqual(versions, sorted(set(versions), key=upstream.order))
        for row in rows:
            self.assertEqual(row['advisory'], '-' in row['version'])
            self.assertRegex(row['commit'], '^[0-9a-f]{40}$')
            for arch in matrix.OPENWRT:
                self.assertRegex(row['archives'][arch], '^[0-9a-f]{64}$')
        stable = [r for r in rows if not r['advisory']][-1]
        self.assertTrue(stable['boundary'])
        for arch in matrix.OPENWRT:
            self.assertRegex(stable['archives'][arch + '-musl'], '^[0-9a-f]{64}$')

    def test_reject_unverified_cache(self):
        with TemporaryDirectory() as temp:
            path = Path(temp) / 'fixture'
            path.write_bytes(b'tampered')
            with self.assertRaises(ValueError):
                matrix.verified(path, '', '0' * 64)

    def test_channels_and_annotated_tags(self):
        sha = 'a' * 40
        tags = upstream.parse_tags('\n'.join(f'{sha} refs/tags/{tag}' for tag in [
            'v1.14.10', 'v1.15.0-beta.12', 'v1.14.0-alpha.1', 'v1.13.4', 'v1.15.0-unsafe',
        ]) + '\n' + 'b' * 40 + ' refs/tags/v1.14.10^{}')
        self.assertEqual(tags['v1.14.10'], 'b' * 40)
        pins = {'v1.14.9': sha, 'v1.15.0-beta.2': sha}
        self.assertEqual(list(upstream.pending(tags, pins)), [
            ('v1.14.9', 'v1.14.10'), ('v1.15.0-beta.2', 'v1.15.0-beta.12')])
        with self.assertRaises(ValueError):
            list(upstream.pending({'v1.14.9': 'changed'}, pins))

    def test_backports_and_new_minor(self):
        pins = dict.fromkeys(['v1.14.9', 'v1.15.0-beta.1', 'v1.15.0'], 'sha')
        tags = dict.fromkeys(['v1.14.9-rc.3', 'v1.14.10-rc.1', 'v1.14.10',
                              'v1.15.0-alpha.9', 'v1.16.0-alpha.1', 'v1.16.0'], 'sha')
        self.assertEqual(list(upstream.pending(tags, pins)), [
            ('v1.14.9', 'v1.14.10-rc.1'), ('v1.14.9', 'v1.14.10'),
            ('v1.15.0', 'v1.16.0-alpha.1'), ('v1.15.0', 'v1.16.0')])

    def test_compare(self):
        with patch('upstream.read', side_effect=['{"a":1}', '{"a": 1}', 'old', 'new',
                                                'same', 'same', 'same', 'same']):
            diff, missing = upstream.compare(None, 'a', 'b')
        self.assertEqual(missing, [])
        self.assertEqual(list(diff), ['docs/deprecated.md'])
        self.assertIn('+new', diff['docs/deprecated.md'])

    def test_compare_after_docs_moved(self):
        def compare(absent):
            with patch('upstream.read', side_effect=lambda repo, sha, path:
                       None if (sha, path) in absent else '{}'):
                return upstream.compare(None, 'a', 'b')
        moved = 'docs/deprecated.md'
        diff, missing = compare({('b', moved)})
        self.assertEqual((list(diff), missing), ([moved], [moved]))
        self.assertEqual(compare({('a', moved), ('b', moved)}), ({}, [moved]))
        # Only the moved page may be absent. Anything else needs a review.
        with self.assertRaises(ValueError):
            compare({('b', 'experimental/deprecated/constants.go')})

    def test_read_status(self):
        with patch('subprocess.check_output', return_value='body\n\n200'):
            self.assertEqual(upstream.read(None, 'a', 'f'), 'body\n')
        with patch('subprocess.check_output', return_value='404: Not Found\n404'):
            self.assertIsNone(upstream.read(None, 'a', 'f'))
        with patch('subprocess.check_output', return_value='busy\n503'):
            with self.assertRaises(ValueError):
                upstream.read(None, 'a', 'f')
