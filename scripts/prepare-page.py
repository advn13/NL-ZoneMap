"""Generate crawlable office links and matching structured data from the fallback feed."""
import html
import json
import re
from prepare import PUBLIC, write

offices = json.loads((PUBLIC / 'data/offices-snapshot.json').read_text(encoding='utf-8'))['offices']
items = [{'@type': 'ListItem', 'position': index, 'item': {
    '@type': 'Organization', 'name': office['title'], 'url': office['link']}}
    for index, office in enumerate(offices, 1)]
schema = {'@context': 'https://schema.org', '@type': 'CollectionPage',
          'name': 'Verzorgingsgebied Dovida', 'inLanguage': 'nl-NL',
          'about': {'@type': 'Organization', 'name': 'Dovida', 'url': 'https://dovida.nl/'},
          'mainEntity': {'@type': 'ItemList', 'numberOfItems': len(items), 'itemListElement': items}}
directory = '<ul>\n' + '\n'.join('<li><a href="' + html.escape(office['link'], quote=True) + '">' +
                                   html.escape(office['title']) + '</a></li>' for office in offices) + '\n</ul>'
path = PUBLIC / 'index.html'
page = path.read_text(encoding='utf-8')
page, count = re.subn(r'(?<=<!-- OFFICE_DIRECTORY -->).*?(?=<!-- /OFFICE_DIRECTORY -->)',
                     lambda match: '\n' + directory + '\n', page, flags=re.S)
if count != 1:
    raise ValueError('Office directory marker missing or duplicated')
page, count = re.subn(r'(<script id="office-schema" type="application/ld\+json">).*?(</script>)',
                     lambda match: match[1] + json.dumps(schema, ensure_ascii=False).replace('<', '\\u003c') + match[2], page, flags=re.S)
if count != 1:
    raise ValueError('Structured data marker missing or duplicated')
write(path, page.encode('utf-8'))
print(f'Generated {len(items)} visible office links and matching structured data.')
