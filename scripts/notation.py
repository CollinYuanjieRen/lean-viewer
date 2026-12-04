"""Resolve canonical names before rendering any chapter, diagram or handoff."""
import html
import json
import subprocess
from pathlib import Path

def concordance(lexicon, meta, ids, root, out):
    """Return a static HTML disclosure; write matching Markdown for a reader's GPT."""
    if not lexicon:
        return '', ''
    esc = html.escape
    terms = lexicon['declarations']
    parameters = lexicon['parameters']
    formulas = sorted({r['tex'] for r in [*terms.values(), *parameters] if r.get('tex')})
    math = json.loads(subprocess.check_output(
        ['node', Path(__file__).with_name('typeset.cjs')],
        input=json.dumps(formulas), text=True))
    def key_link(name, label):
        return ('<a href="#declaration/' + esc(root) + '/' + esc(name) + '"><code>'
                + esc(label) + '</code></a>')

    def citation(term):
        ref = esc(term['reference'])
        url = term.get('sourceUrl')
        return '<a href="' + esc(url) + '" target="_blank" rel="noopener">' + ref + '</a>' if url else ref

    # Each alias remains a distinct graph node with its original source link.
    index = {}
    for name, term in terms.items():
        for key in (name, *term.get('aliases', [])):
            if key in index:
                raise ValueError('Repeated dictionary identifier: ' + key)
            index[key] = term
            item = meta.setdefault(ids[key], {})
            item.update(label=term['title'], text=term['prose'], reference=term['reference'])
            if 'sourceUrl' in term:
                item['sourceUrl'] = term['sourceUrl']
            if 'tex' in term:
                item.update(tex=term['tex'], math=math[term['tex']])

    sections = []
    md = ['# Notation and terminology', '', 'Each entry identifies its paper or Lean construction.', '']
    for title, entries in [('Mathematical names', terms.items()),
                           ('Scoped parameters', [(p['owner'],p) for p in parameters])]:
        sections.append('<h3>'+title+'</h3><dl>')
        md.extend(['## '+title,''])
        for name, term in entries:
            symbol = math.get(term.get('tex'), '')
            header = esc(term['title'])
            binding = term.get('bindings')
            label = name + (' · '+binding if binding else '')
            keys = [(name, label)] + [(a, a) for a in term.get('aliases', [])]
            links = ' · '.join(key_link(n, text) for n,text in keys)
            sections.append('<dt>'+header+(' · '+symbol if symbol else '')+'</dt><dd>'+esc(term['prose'])+' <small>'+citation(term)+'</small><br>'+links+'</dd>')
            ref = term['reference']
            if term.get('sourceUrl'):
                ref = '['+ref+']('+term['sourceUrl']+')'
            md.extend(['### '+term['title'], '', *(['$'+term['tex']+'$', ''] if symbol else []),
                       term['prose'], '', ref+' · '+' · '.join('`'+text+'`' for _,text in keys), ''])
        sections.append('</dl>')
    (out/'notation.md').write_text('\n'.join(md))
    (out/'dictionary.json').write_text(json.dumps(lexicon,ensure_ascii=False,indent=2)+'\n')
    notation = '<details class="notes vocabulary"><summary>Notation and terminology</summary>'+''.join(sections)+'</details>'

    lookups = [(name, name, term) for name, term in index.items()]
    lookups.extend((p['owner'], p['owner']+' · '+p['bindings'], p) for p in parameters)
    rows = []
    for owner, label, term in sorted(lookups, key=lambda row: row[1].casefold()):
        formula = math.get(term.get('tex'), '')
        rows.append('<tr data-tex="'+esc(term.get('tex',''))+'"><th scope="row">'
                    +key_link(owner,label)+'</th><td>'+esc(term['title'])
                    +(' · '+formula if formula else '')+'</td></tr>')
    dictionary = ('<details id="dictionary" class="notes vocabulary"><summary>Dictionary</summary>'
                  '<label for="dictionary-find">Find a Lean or mathematical name</label>'
                  '<input type="search" id="dictionary-find" autocomplete="off">'
                  '<table><thead><tr><th scope="col">Lean declaration or binding</th><th scope="col">Mathematical name</th>'
                  '</tr></thead><tbody>'+''.join(rows)+'</tbody></table>'
                  '<p id="dictionary-empty" hidden>No matching entry.</p></details>')
    return notation, dictionary
