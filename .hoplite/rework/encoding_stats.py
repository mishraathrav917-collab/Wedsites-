from pathlib import Path
import collections

FILES = [
    '.hoplite/attachments/art_upload_9a5c6f070f0345f58e3d1c927418997a/original_file (4).txt',
    '.hoplite/rework/pre-cleanup.user.js',
    'original-file-animation-fixed.user.js',
]

for name in FILES:
    text = Path(name).read_text(encoding='utf-8')
    counts = collections.Counter(ch for ch in text if ord(ch) > 127)
    lines = sorted({i + 1 for i, line in enumerate(text.splitlines()) if any(ord(ch) > 127 for ch in line)})
    print(name, 'non-ASCII chars:', sum(counts.values()), 'distinct:', len(counts), 'lines:', len(lines), 'first:', lines[:12])
    print('   ', ''.join(sorted(counts))[:160])
