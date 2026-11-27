"""Make Android-safe static font instances from the supplied SF Pro variable font.

Requires fonttools; only used when regenerating design assets, never at app runtime.
"""
from pathlib import Path
import sys

root = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(root / '.expo' / 'font-tools'))
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont
from fontTools import subset
import json

content = (root / 'src' / 'design' / 'screens.json').read_text(encoding='utf-8')
# Keep all supplied design characters plus Latin/Indonesian input and punctuation.
characters = set(range(0x20, 0x250)) | set(range(0x2000, 0x2070)) | {ord(char) for char in content}

for label, optical_size in [('Text', 17), ('Display', 28)]:
    for weight in [400, 500, 600, 700]:
        font = TTFont(root / 'assets' / 'pen' / 'SF-Pro.ttf')
        instance = instantiateVariableFont(font, {'wght': weight, 'opsz': optical_size}, inplace=True)
        options = subset.Options()
        options.name_IDs = ['*']
        options.name_languages = ['*']
        subsetter = subset.Subsetter(options=options)
        subsetter.populate(unicodes=characters)
        subsetter.subset(instance)
        instance.save(root / 'assets' / 'pen' / f'SFPro-{label}-{weight}.ttf')
print('Generated static SF Pro Text and Display fonts at the four weights used by AERIVA.')
