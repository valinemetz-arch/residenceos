# Builds lib/templates/subcontract-template.docx from the owner's master
# "Paseo sub contractor agreement.docx" by inserting {{TOKENS}} that the award
# flow (lib/subcontract.ts) fills in. Re-run if the master agreement changes.
import re, shutil, zipfile, sys
SRC = "lib/templates/subcontract-source.docx"
OUT = "lib/templates/subcontract-template.docx"
z = zipfile.ZipFile(SRC)
x = z.read("word/document.xml").decode()
paras = re.findall(r"<w:p[ >].*?</w:p>", x, flags=re.S)
def txt(p): return "".join(re.findall(r"<w:t[^>]*>([^<]*)</w:t>", p))
RUN = '<w:r><w:rPr><w:sz w:val="24"/></w:rPr><w:t xml:space="preserve">{}</w:t></w:r>'
ANCHOR = '<w:r><w:rPr><w:color w:val="FFFFFF"/><w:sz w:val="2"/></w:rPr><w:t>{}</w:t></w:r>'

def replace_text(p, old, new):
    """Replace text inside a paragraph even when it spans several runs."""
    ts = list(re.finditer(r"(<w:t[^>]*>)([^<]*)(</w:t>)", p))
    joined = "".join(m.group(2) for m in ts)
    i = joined.find(old)
    if i < 0:
        return p, False
    e = i + len(old)
    out, pos, newtexts = [], 0, []
    for m in ts:
        t = m.group(2); a, b = pos, pos + len(t); pos = b
        if b <= i or a >= e:
            newtexts.append(t)
        else:
            keep_pre = t[: max(0, i - a)] if a <= i else ""
            keep_post = t[e - a:] if e < b else ""
            newtexts.append(keep_pre + (new if a <= i < b or (i < a and not any(nt is None for nt in newtexts) and False) else "") + keep_post)
    # make sure the replacement landed (start run)
    res, last = [], 0
    for m, nt in zip(ts, newtexts):
        res.append(p[last:m.start()]); res.append(m.group(1).replace("<w:t>", '<w:t xml:space="preserve">') + nt + m.group(3)); last = m.end()
    res.append(p[last:])
    return "".join(res), True
new = {}
def append(i, token):
    p = new.get(i, paras[i]); new[i] = p[: p.rfind("</w:p>")] + RUN.format(token) + "</w:p>"
for i, label, tok in [(9, "SUBCONTRACTOR:", " {{SUB_NAME}}"), (22, "Trade:", " {{TRADE}}"), (25, "Office Phone:", " {{SUB_PHONE}}"), (30, "Email:", " {{SUB_EMAIL}}"), (35, "CSLB License #:", " {{SUB_LICENSE}}")]:
    assert txt(paras[i]).strip() == label, (i, txt(paras[i])); append(i, tok)
p = paras[38]
assert "made and entered into this" in p and "”) and " in p
p = p.replace("made and entered into this</w:t>", "made and entered into this {{DATE}}</w:t>", 1)
p = p.replace("”) and </w:t>", "”) and {{SUB_NAME}} </w:t>", 1)
new[38] = p
assert txt(paras[337]).startswith("Signature")
p = paras[337]
p = p.replace("<w:pPr>", "<w:pPr>", 1)
k = p.find("</w:pPr>") + len("</w:pPr>")
p = p[:k] + ANCHOR.format("/on1/") + p[k:]
p = p.replace("<w:tab/><w:t>Signature</w:t>", "<w:tab/></w:r>" + ANCHOR.format("/sn1/") + '<w:r><w:rPr><w:sz w:val="24"/></w:rPr><w:t>Signature</w:t>', 1)
new[337] = p
assert txt(paras[339]).startswith("By: Valeska Nemetz"); append(339, "{{SUB_SIGNER}}")
assert "Address of Subcontractor:" in txt(paras[342])
new[342] = paras[342].replace("Curtis &amp; Valeska Nemetz", "{{SUB_ADDRESS}}") if "Curtis &amp; Valeska Nemetz</w:t>" in paras[342] else paras[342]
assert "THE PROJECT:" in txt(paras[348])
new[348] = re.sub(r"1348 CECELIA CT\. San Luis Obispo, CA 93401", "1330 PASEO DE CABALLO, San Luis Obispo, CA 93405", paras[348])
assert txt(paras[367]) == "PLANS &amp; SPECIFICATIONS" and txt(paras[368]) == ""
new[368] = paras[368][: paras[368].rfind("</w:p>")] + RUN.format("{{EXHIBIT_B}}") + "</w:p>"
assert txt(paras[376]).startswith("Contract Prices")
new[376] = paras[376][: paras[376].rfind("</w:p>")] + RUN.format(" Subcontract Amount (lump sum): {{AMOUNT}}.") + "</w:p>"

# --- Cleanup of the master text (owner-requested, 11/30/26) ---
# Lender references removed for now; duplicated "Owner, Owner" phrasing and typos fixed.
FIXES = [
    (39, "as provided in this Subcontractor.", "as provided in this Subcontract."),
    (57, "as may be modified in by written change order", "as may be modified by written change order"),
    (73, "delivered to the Owner, Owner, and Lender in accordance", "delivered to the Owner in accordance"),
    (126, "WITH ANY OWNER, LENDER, OWNER, OR DESIGN PROFESSIONAL", "WITH ANY OWNER OR DESIGN PROFESSIONAL"),
    (194, "to protect Owner, Lender, and/or Owner from loss", "to protect Owner from loss"),
    (194, "penalties assessed against Owner, Lender, and/or Owner for failure", "penalties assessed against Owner for failure"),
    (203, "hold harmless Owner, Lender, and Owner, their officers", "hold harmless Owner, its officers"),
    (239, "claim of lien against Owner, Lender, or Owner for any", "claim of lien against Owner for any"),
    (398, "Absent written agreement or modification by Owner, Owner agrees", "Absent written agreement or modification by Owner, Owner agrees"),
]
for i, old, newtxt in FIXES:
    src = new.get(i, paras[i])
    out, ok = replace_text(src, old, newtxt)
    assert ok, (i, old)
    new[i] = out
# Remove the lender block in Exhibit A (LENDER(S), its mailing address lines).
for i in (360, 361, 362, 363):
    assert any(k in txt(paras[i]) for k in ("LENDER", "Mailing Address", "5201 California", "Bakersfield")), (i, txt(paras[i]))
    new[i] = ""
# Architect of record on the cover block.
assert txt(paras[27]).strip() == "Architect:"
append(27, " Jennifer Martin Architecture + Design")

for i, p in new.items():
    x = x.replace(paras[i], p, 1)
assert "LENDER" not in re.sub(r"<[^>]+>", "", x) and "Lender" not in re.sub(r"<[^>]+>", "", x), "lender text remains"
for t in ["{{SUB_NAME}}", "{{TRADE}}", "{{DATE}}", "{{EXHIBIT_B}}", "{{AMOUNT}}", "/sn1/", "/on1/", "{{SUB_ADDRESS}}"]:
    assert t in x, t
with zipfile.ZipFile(OUT, "w", zipfile.ZIP_DEFLATED) as out:
    for item in z.infolist():
        out.writestr(item, x if item.filename == "word/document.xml" else z.read(item.filename))
print("built", OUT)
