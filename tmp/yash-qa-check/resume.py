from pathlib import Path
from docx import Document
from docx.enum.style import WD_STYLE_TYPE
from docx.enum.text import WD_ALIGN_PARAGRAPH, WD_TAB_ALIGNMENT
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.opc.constants import RELATIONSHIP_TYPE as RT
from docx.shared import Pt, Mm, RGBColor

output = Path('D:/DSA Club/output/Yash Khandal')
output.mkdir(exist_ok=True)
stem = 'Yash Khandal - QA Engineer'
doc = Document()
section = doc.sections[0]
section.page_width, section.page_height = Mm(210), Mm(297)
section.left_margin, section.right_margin = Mm(9), Mm(9)
section.top_margin, section.bottom_margin = Mm(8), Mm(7)
width = section.page_width - section.left_margin - section.right_margin

def configure(name, size, leading, before=0, after=0, bold=False):
    style = doc.styles[name] if name in doc.styles else doc.styles.add_style(name, WD_STYLE_TYPE.PARAGRAPH)
    style.font.name = 'Arial'
    style.font.size = Pt(size)
    style.font.color.rgb = RGBColor(0, 0, 0)
    style.font.bold = bold
    f = style.paragraph_format
    f.space_before, f.space_after = Pt(before), Pt(after)
    f.line_spacing = Pt(leading)
    f.widow_control = False
    return style

configure('Normal', 10.5, 13.8)
configure('Title', 20.5, 25, after=3, bold=True)
configure('Position', 10.5, 14, after=4)
configure('Heading 1', 10.8, 15, before=7, after=4, bold=True)
configure('Entry', 10.4, 15, before=5, after=2, bold=True)
configure('Detail', 10.5, 15, after=2.5)
configure('Skill', 10.5, 15, after=2)
configure('Credential', 10.2, 14, before=1)
configure('Divider', 2, 3, before=7)
for name in ['Title', 'Heading 1']:
    pr = doc.styles[name]._element.get_or_add_pPr()
    for tag in ('pBdr','ind'):
        child = pr.find(qn('w:'+tag))
        if child is not None:
            pr.remove(child)
    rpr = doc.styles[name]._element.get_or_add_rPr()
    fonts = rpr.find(qn('w:rFonts'))
    for k in list(fonts.attrib):
        if 'theme' in k.lower():
            del fonts.attrib[k]
    spacing = rpr.find(qn('w:spacing'))
    if spacing is not None:
        rpr.remove(spacing)

def element(tag, **props):
    e = OxmlElement('w:'+tag)
    for k,v in props.items():
        e.set(qn('w:'+k), str(v))
    return e

def bullet_format(id, symbol, left, hanging):
    numbering = doc.part.numbering_part.element
    abstract = element('abstractNum', abstractNumId=id)
    lvl = element('lvl', ilvl=0)
    for tag,val in [('start',1),('numFmt','bullet'),('lvlText',symbol),('lvlJc','left')]:
        lvl.append(element(tag,val=val))
    pr = element('pPr')
    tabs = element('tabs')
    tabs.append(element('tab',val='num',pos=left))
    pr.extend([tabs,element('ind',left=left,hanging=hanging)])
    rp = element('rPr')
    rp.append(element('rFonts',ascii='Arial',hAnsi='Arial'))
    lvl.extend([pr,rp])
    abstract.append(lvl)
    numbering.insert(0,abstract)
    num = element('num',numId=id)
    num.append(element('abstractNumId',val=id))
    numbering.append(num)

bullet_format(51,'•',440,170)
bullet_format(52,'○',820,190)

def line(left, right='', style='Normal', right_bold=None):
    p = doc.add_paragraph(style=style)
    p.add_run(left)
    if right:
        p.paragraph_format.tab_stops.add_tab_stop(width,WD_TAB_ALIGNMENT.RIGHT)
        r = p.add_run('\t'+right)
        if right_bold is not None:
            r.bold=right_bold
    return p

def heading(title):
    div=doc.add_paragraph(style='Divider')
    div.paragraph_format.left_indent=Pt(9)
    div.paragraph_format.right_indent=Pt(9)
    border=element('pBdr')
    border.append(element('bottom',val='single',sz=5,space=1,color='4D4D4D'))
    div._p.get_or_add_pPr().append(border)
    p=doc.add_paragraph(title,style='Heading 1')
    p.alignment=WD_ALIGN_PARAGRAPH.CENTER
    if title=='EDUCATION':
        p.runs[0].bold=False

def point(text, label=None):
    p=doc.add_paragraph(style='Skill' if label else 'Detail')
    pr=element('numPr')
    pr.extend([element('ilvl',val=0),element('numId',val=51 if label else 52)])
    p._p.get_or_add_pPr().append(pr)
    if label:
        p.paragraph_format.tab_stops.add_tab_stop(Pt(126))
        p.add_run(label).bold=True
        p.add_run('\t')
    p.add_run(text)

def link(p, label, target, underline=True):
    h = OxmlElement('w:hyperlink')
    h.set(qn('r:id'),p.part.relate_to(target, RT.HYPERLINK, is_external=True))
    r = p.add_run(label)
    r.font.name = 'Arial'
    r.font.size = Pt(10.5)
    r.bold = False
    r.font.color.rgb = RGBColor.from_string('202344' if underline else '000000')
    r.underline = underline
    h.append(r._r)
    p._p.append(h)

def contact(p, label):
    p.paragraph_format.tab_stops.add_tab_stop(Pt(365))
    r = p.add_run('\t'+label+' ')
    r.font.size = Pt(10.5)
    r.bold = False

p = line('YASH KHANDAL',style='Title')
contact(p, 'Email:')
link(p,'yashkhandal2003@gmail.com','mailto:yashkhandal2003@gmail.com')
p = doc.add_paragraph()
link(p,'linkedin.com/in/yash-khandal-075b50228','https://www.linkedin.com/in/yash-khandal-075b50228/')
contact(p,'Mobile:')
link(p,'9782414844','tel:+919782414844',False)
p = doc.add_paragraph()
link(p,'github.com/Yash-Khandal','https://github.com/Yash-Khandal')
heading('EDUCATION')
line('JECRC College', 'Jaipur, Rajasthan', 'Entry', False)
line('Bachelor of Technology in Electronics and Communication', '2025', right_bold=True)

heading('SKILLS SUMMARY')
point('Functional testing, test case execution, defect reporting and tracking','Quality assurance')
point('Java, Selenium WebDriver','Test automation')
point('Postman, REST Assured','API testing')
point('Microsoft Azure, Git, GitHub, Jenkins, Docker','Cloud and CI/CD')
point('Requirements analysis, Agile delivery, sprint planning, retrospectives','Methods')

heading('WORK EXPERIENCE')
line('TEST AUTOMATION ENGINEER | CAPGEMINI','Jun 2026 – Present','Entry')
line('Medica healthcare project','Hyderabad, Telangana, India')
point('Execute functional test cases to verify Medica application features against business requirements.')
point('Report defects found during testing and track them with developers and business stakeholders.')
point('Participate in sprint planning, daily stand-ups, backlog discussions, and retrospectives.')

line('TEST AUTOMATION TRAINEE | CAPGEMINI','Sep 2025 – Jun 2026','Entry')
point('Shadowed the Volkswagen team and learned its testing processes through knowledge transfer sessions.')
point('Completed Selenium WebDriver training and studied API testing concepts as part of project preparation.')

line('TRAINEE – CLOUD AND AUTOMATION | CAPGEMINI','Feb 2025 – May 2025','Entry')
point('Practiced test automation and Azure deployment in guided labs for Capgemini’s Left Shift Program.')
point('Studied Selenium testing, API testing, and CI/CD workflows using Git and Jenkins.')

heading('PROJECTS')
line('Medica QA Testing | Provider Directory','Jun 2026 – Present','Entry')
point('Analyze requirements for Provider Directory workflows with developers and business stakeholders.')
point('Run test scenarios for the directory and compare the results with the expected behavior for each feature.')

heading('CERTIFICATES')
def certificate_detail(label, year):
    p = line(label, year, 'Detail', True)
    pr = element('numPr')
    pr.extend([element('ilvl', val=0), element('numId', val=52)])
    p._p.get_or_add_pPr().append(pr)

line('Capgemini OCEAN Certified | Test Automation Engineer',style='Entry')
certificate_detail('L2 – QA Automation – API','2026')
certificate_detail('L1 – QA Automation – API','2025')
line('Microsoft Certified',style='Entry')
certificate_detail('Azure Data Fundamentals','2026')
certificate_detail('Azure Fundamentals','2025')
for label,year in [
    ('Capgemini L1 Industry Certification – Life Sciences','2026'),
    ('Anthropic Claude Certified Architect – Foundations Certification','2026'),
    ('GitHub Copilot','2026'),
    ('Activate AI Foundation badge','2026'),
]:
    line(label,year,'Entry',True)
doc.core_properties.author='Yash Khandal'
doc.core_properties.title='Yash Khandal | Software Test Engineer'
doc.core_properties.subject='Software quality assurance and test engineering'
doc.core_properties.comments=''
doc.save(output/(stem+'.docx'))
