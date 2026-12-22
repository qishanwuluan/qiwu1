"""Offline setup regression tests use temporary directories, never the real desktop."""
import contextlib
import io
import json
import os
from pathlib import Path
import sys
import tempfile
import unittest
from unittest.mock import patch
import zlib

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import setup_helper as setup


class SetupTests(unittest.TestCase):
    def setUp(self):
        work = tempfile.TemporaryDirectory(prefix='nt16-test-')
        self.addCleanup(work.cleanup)
        self.base = Path(work.name)
        self.src = self.base / '解压目录 A'
        self.dest = self.base / '新位置 & 安装 B'
        self.manifest = self.src / setup.MANIFEST
        self.files = []
        for name in (*setup.BASIC, setup.GUIDE, 'web/空 文件.txt'):
            path = self.src / name
            path.parent.mkdir(parents=True, exist_ok=True)
            data = b'' if name == 'web/空 文件.txt' else name.encode()
            path.write_bytes(data)
            self.files.append(dict(path=name, size=len(data), crc32=f'{zlib.crc32(data):08x}'))
        self.write_manifest(self.files)
        self.entries = setup.preflight(self.src)
        self.enterContext(contextlib.redirect_stdout(io.StringIO()))

    def write_manifest(self, rows):
        self.manifest.write_text(json.dumps({'files': rows}), encoding='utf-8')

    def test_long_target_is_refused_before_copy(self):
        deep=self.base / ('长路径' * 70)
        with self.assertRaisesRegex(setup.SetupError, '安装位置过深'):
            setup.install(self.src,self.entries,deep)
        self.assertFalse(deep.exists())

    def test_cli_and_allowlisted_copy(self):
        (self.src / '本机设置.json').write_bytes(b'private')
        with patch.object(setup, 'ROOT', self.src), patch.object(setup, 'shortcuts') as links:
            self.assertEqual(setup.main(['--check']), 0)
            self.assertEqual(setup.main(['--portable', '--no-shortcut']), 0)
            self.assertFalse(self.dest.exists())
            self.assertEqual(setup.main(['--install', str(self.dest), '--no-shortcut']), 0)
            links.assert_not_called()
        self.assertFalse((self.dest / '本机设置.json').exists())
        self.assertEqual(setup.preflight(self.dest), self.entries)
        setup.verify(self.dest, self.entries)

    def test_empty_folder_ok_nonempty_source_and_child_rejected(self):
        self.dest.mkdir()
        self.assertEqual(setup.install(self.src, self.entries, self.dest), self.dest)
        sentinel = self.dest / '现有用户数据'
        sentinel.write_bytes(b'keep')
        for bad in (self.dest, self.src, self.src / '里面', self.base, 'relative'):
            with self.subTest(target=bad), self.assertRaises(setup.SetupError):
                setup.install(self.src, self.entries, bad)
        self.assertEqual(sentinel.read_bytes(), b'keep')

    def test_corrupt_file_same_length_rolls_back(self):
        corrupt = self.src / 'app.py'
        corrupt.write_bytes(b'?' * corrupt.stat().st_size)
        with self.assertRaisesRegex(setup.SetupError, 'app.py'):
            setup.install(self.src, setup.preflight(self.src), self.dest)
        self.assertFalse(self.dest.exists())
        self.assertEqual(list(self.base.glob('.nt16-*')), [])

    def test_missing_file_or_incomplete_manifest(self):
        self.write_manifest(self.files[1:])
        with self.assertRaises(setup.SetupError):
            setup.preflight(self.src)
        self.write_manifest(self.files)
        (self.src / 'web/app.js').unlink()
        with self.assertRaises(setup.SetupError):
            setup.preflight(self.src)

    def test_no_manifest_check_only(self):
        self.manifest.unlink()
        self.assertEqual(setup.preflight(self.src), [])
        with self.assertRaises(setup.SetupError):
            setup.install(self.src, [], self.dest)

    def test_unsafe_paths_and_invalid_fields(self):
        for name in ('../x', 'web/../../x', 'web//x', 'web/./x', 'C:/x', '/x',
                     r'web\..\x', 'web/a:ads', 'web/con.txt', 'web/aux ', 'app.PY', setup.MANIFEST):
            self.write_manifest([*self.files, dict(self.files[0], path=name)])
            with self.subTest(path=name), self.assertRaises(setup.SetupError):
                setup.read_manifest(self.src)
        for fields in ({'size': True}, {'size': -1}, {'crc32': 'notacrc'}, {'crc32': '1234'}):
            self.write_manifest([dict(self.files[0], **fields)])
            with self.subTest(fields=fields), self.assertRaises(setup.SetupError):
                setup.read_manifest(self.src)

    def test_insufficient_space(self):
        with patch.object(setup.shutil, 'disk_usage') as disk:
            disk.return_value.free = 0
            with self.assertRaisesRegex(setup.SetupError, '磁盘'):
                setup.install(self.src, self.entries, self.dest)
        self.assertFalse(self.dest.exists())

    @unittest.skipUnless(os.name == 'nt', 'Windows only')
    def test_vc_and_vulkan_diagnostics_are_nonblocking(self):
        with patch('ctypes.WinDLL', side_effect=OSError):
            tips = '\n'.join(setup.runtime_advice())
        for term in ('msvcp140.dll', 'vcruntime140.dll', 'vcruntime140_1.dll', 'vcomp140.dll', 'CPU', 'aka.ms'):
            self.assertIn(term, tips)

    @unittest.skipUnless(os.name == 'nt', 'Windows only')
    def test_shortcuts_use_temp_desktop(self):
        desktop = self.base / '临时桌面'
        desktop.mkdir()
        setup.shortcuts(self.src, desktop)
        setup.shortcuts(self.src, desktop)
        self.assertEqual(len(list(desktop.glob('*.lnk'))), 2)
        links = [p.read_bytes() for p in desktop.glob('*.lnk')]
        for filename in (setup.START, setup.GUIDE):
            self.assertTrue(any(filename.encode('utf-16le') in link for link in links))


if __name__ == '__main__':
    unittest.main()
