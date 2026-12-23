from pathlib import Path
from copy import deepcopy
from docx import Document
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.opc.constants import RELATIONSHIP_TYPE as RT
from docx.shared import RGBColor, Pt
from docx.text.paragraph import Paragraph

folder = Path(r'D:/DSA Club/output/Yash Khandal')
doc = Document(folder / 'Yash Khandal - QA Engineer.docx')
out = folder / 'Yash Khandal - QA Engineer - Updated.docx'
original = {p.text: p for p in doc.paragraphs if p.text}

def para(fragment):
    return next(p for s, p in original.items() if s.startswith(fragment))

def delete(p):
    p._p.getparent().remove(p._p)

def replace(fragment, text):
    p = para(fragment)
    p.clear()
    p.add_run(text)
    return p

def copy_after(p, fmt):
    e = deepcopy(fmt._p)
    p._p.addnext(e)
    new = Paragraph(e, p._parent)
    new.clear()
    return new

def add_link(p, text, uri):
    h = OxmlElement('w:hyperlink')
    h.set(qn('r:id'), doc.part.relate_to(uri, RT.HYPERLINK, is_external=True))
    run = p.add_run(text)
    run.font.name = 'Arial'
    run.font.size = Pt(10.5)
    run.font.bold = False
    run.font.underline = True
    run.font.color.rgb = RGBColor.from_string('0563C1')
    h.append(run._r)
    p._p.append(h)

linkedin = 'https://www.linkedin.com/in/yash-khandal-075b50228/'
github = 'https://github.com/Yash-Khandal'
project = github + '/Selenium-Testing-JAVA-'
p = doc.paragraphs[1]
p.clear()
add_link(p,'LinkedIn',linkedin)
p.add_run(' | ')
add_link(p,'GitHub',github)
p.add_run('\tMobile: ')
add_link(p,'9782414844','tel:+919782414844')
delete(doc.paragraphs[2])

def skill(fragment, label, value):
    p = para(fragment)
    p.clear()
    p.add_run(label).bold = True
    p.add_run('\t' + value)

skill('Quality assurance', 'Quality assurance', 'Functional testing, test case execution, defect reporting and tracking')
skill('Test automation', 'UI test automation', 'Java, Selenium WebDriver, TestNG')
skill('API testing', 'API testing tools', 'Postman, REST Assured')
skill('Cloud and CI/CD', 'Development tools', 'Maven, Jenkins, Git, GitHub')
skill('Methods', 'Cloud tools', 'Microsoft Azure, Docker')

replace('Medica healthcare project','Medica QA Testing | Provider Directory\tHyderabad, Telangana, India')
replace('Execute functional test cases','Clarify Provider Directory requirements with developers and business stakeholders.')
replace('Report defects found','Execute functional test cases to check directory workflows against the agreed requirements.')
p = replace('Participate in sprint planning','Document discrepancies as defects and track their status with the development team.')
extra = copy_after(p,p)
extra.add_run('Participate in Agile sprint planning, backlog reviews, daily stand-ups, and retrospectives.')

replace('Shadowed the Volkswagen','Shadowed the Volkswagen team during onboarding to learn its test automation process.')
replace('Completed Selenium WebDriver','Completed Selenium WebDriver training and studied API testing concepts in preparation for project work.')
replace('Practiced test automation','Practiced test automation and Azure deployment in the Left Shift Program’s guided labs and simulations.')
replace('Studied Selenium testing','Studied Selenium and API testing, version control with Git, and continuous integration with Jenkins.')

p = para('Medica QA Testing | Provider Directory')
p.clear()
p.add_run('Flight Search UI Automation (Personal Project) | ')
add_link(p,'GitHub',project)
p.add_run('\tMay 2026')
replace('Analyze requirements for Provider','Automated a MakeMyTrip flight search in Java with Selenium WebDriver and TestNG, from selecting the route and departure date to submitting the search in headless Chrome.')
p = replace('Run test scenarios','Used explicit waits for city suggestions and the date picker. Added a TestNG assertion to check for homepage offers when the search returned no flight listings.')
extra = copy_after(p,p)
extra.add_run('Configured a Jenkins pipeline to compile the Maven project, run tests, and publish TestNG results.')

p = para('Capgemini OCEAN Certified')
p.clear()
p.add_run('Capgemini OCEAN Certified | Test Automation Engineer – QA Automation – API')
p = replace('L2 – QA Automation', 'L2 (2026) and L1 (2025)')
delete(para('L1 – QA Automation'))
delete(para('Microsoft Certified'))
for part in ('Azure Data Fundamentals','Azure Fundamentals'):
    p=para(part)
    year=p.text.split('\t')[-1]
    pr=p._p.get_or_add_pPr()
    bullet=pr.find(qn('w:numPr'))
    if bullet is not None:
        pr.remove(bullet)
    p.clear()
    p.style=doc.styles['Entry']
    p.add_run('Microsoft Certified: '+part+'\t'+year)
p=para('GitHub Copilot')
p.clear()
p.add_run('GitHub Copilot  |  Activate AI Foundation badge\t2026')
delete(para('Activate AI Foundation badge'))
credentials = False
for p in doc.paragraphs:
    if p.text == 'CERTIFICATES':
        credentials = True
    elif credentials and p.style.name == 'Entry':
        p.paragraph_format.space_before = Pt(2)
        p.paragraph_format.space_after = Pt(1)
doc.save(out)
