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
for i, p in new.items():
    x = x.replace(paras[i], p, 1)
for t in ["{{SUB_NAME}}", "{{TRADE}}", "{{DATE}}", "{{EXHIBIT_B}}", "{{AMOUNT}}", "/sn1/", "/on1/", "{{SUB_ADDRESS}}"]:
    assert t in x, t
with zipfile.ZipFile(OUT, "w", zipfile.ZIP_DEFLATED) as out:
    for item in z.infolist():
        out.writestr(item, x if item.filename == "word/document.xml" else z.read(item.filename))
print("built", OUT)
