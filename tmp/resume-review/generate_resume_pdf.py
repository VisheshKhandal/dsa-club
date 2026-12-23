from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle
from reportlab.lib.units import inch
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.platypus import SimpleDocTemplate, Paragraph, Spacer, Table, TableStyle, HRFlowable

OUT = "output/Vishesh_Khandal_SDE_Resume.pdf"
pdfmetrics.registerFont(TTFont("Arial", r"C:\Windows\Fonts\arial.ttf"))
pdfmetrics.registerFont(TTFont("Arial-Bold", r"C:\Windows\Fonts\arialbd.ttf"))
pdfmetrics.registerFont(TTFont("Arial-Italic", r"C:\Windows\Fonts\ariali.ttf"))
pdfmetrics.registerFontFamily("Arial", normal="Arial", bold="Arial-Bold", italic="Arial-Italic", boldItalic="Arial-Bold")

navy, ink, muted = "#192B45", "#1D2632", "#4E5A68"
rule = colors.HexColor("#A6AFBA")
styles = {
    "contact": ParagraphStyle("contact", fontName="Arial", fontSize=9.5, leading=12, textColor=ink),
    "contact_right": ParagraphStyle("contact_right", fontName="Arial", fontSize=9.4, leading=12, textColor=ink, alignment=2),
    "section": ParagraphStyle("section", fontName="Arial-Bold", fontSize=11, leading=13.4, textColor=navy, alignment=1),
    "entry": ParagraphStyle("entry", fontName="Arial-Bold", fontSize=11.2, leading=13.5, textColor=ink),
    "body": ParagraphStyle("body", fontName="Arial", fontSize=11.1, leading=13.8, textColor=ink),
    "skill": ParagraphStyle("skill", fontName="Arial", fontSize=10.9, leading=13.3, textColor=ink),
    "tech": ParagraphStyle("tech", fontName="Arial-Italic", fontSize=9.7, leading=11.5, textColor=muted, leftIndent=12),
    "bullet": ParagraphStyle("bullet", fontName="Arial", fontSize=11.1, leading=13.7, textColor=ink, leftIndent=15, firstLineIndent=-11, spaceAfter=1.6),
}

def p(text, style):
    return Paragraph(text, styles[style])

def section(title):
    return [Spacer(1, 6), p(title.upper(), "section"), Spacer(1, 1.8),
            HRFlowable(width="100%", thickness=0.55, color=rule, spaceAfter=3.5)]

def row(left, right, left_style="entry", right_style="entry"):
    content_width = A4[0] - 2 * 0.56 * inch
    table = Table([[p(left, left_style), "", p(right, right_style)],],
                  colWidths=[content_width - 149, 14, 135], hAlign="LEFT")
    table.setStyle(TableStyle([
        ("VALIGN", (0, 0), (-1, -1), "TOP"), ("ALIGN", (2, 0), (2, 0), "RIGHT"),
        ("LEFTPADDING", (0, 0), (-1, -1), 0), ("RIGHTPADDING", (0, 0), (-1, -1), 0),
        ("TOPPADDING", (0, 0), (-1, -1), 0), ("BOTTOMPADDING", (0, 0), (-1, -1), 0),
    ]))
    return table

def bullet(text):
    return Paragraph("- " + text, styles["bullet"])

def project(title, date, stack, bullets):
    result = [row(title, date), Spacer(1, 0.5), p(stack, "tech"), Spacer(1, 1)]
    result.extend(bullet(item) for item in bullets)
    result.append(Spacer(1, 3.4))
    return result

story = []
left = (
    f'<font name="Arial-Bold" size="20" color="{navy}">VISHESH KHANDAL</font><br/>'
    f'<font size="9.5"><link href="https://www.linkedin.com/in/vishesh-khandal-451826310" color="{ink}">LinkedIn</link>  |  '
    f'<link href="https://github.com/VisheshKhandal" color="{ink}">GitHub</link>  |  '
    f'<link href="https://leetcode.com/u/VisheshKhandal/" color="{ink}">LeetCode</link>  |  Jaipur, Rajasthan, India</font>'
)
right = (
    f'<link href="mailto:visheshkhandal2007@gmail.com" color="{ink}">visheshkhandal2007@gmail.com</link><br/>'
    f'<link href="tel:+919256771844" color="{ink}">+91-9256771844</link>'
)
content_width = A4[0] - 2 * 0.56 * inch
header = Table([[p(left, "contact"), p(right, "contact_right")]],
               colWidths=[content_width - 205, 205], hAlign="LEFT")
header.setStyle(TableStyle([
    ("VALIGN", (0, 0), (-1, -1), "MIDDLE"), ("ALIGN", (1, 0), (1, 0), "RIGHT"),
    ("LEFTPADDING", (0, 0), (-1, -1), 0), ("RIGHTPADDING", (0, 0), (-1, -1), 0),
    ("TOPPADDING", (0, 0), (-1, -1), 0), ("BOTTOMPADDING", (0, 0), (-1, -1), 2),
]))
story += [header, Spacer(1, 4), HRFlowable(width="100%", thickness=0.8, color=rule, spaceAfter=1)]

story += section("Education")
story += [row("JECRC Foundation", "Jaipur, Rajasthan"), Spacer(1, 1.3),
          row("B.Tech, Electronics and Communication Engineering", "2024-2028", "body", "body"),
          Spacer(1, 1.2), p("<b>CGPA:</b> 8.2/10  |  <b>Expected graduation:</b> 2028", "body"),
          p("<b>Coursework:</b> Data Structures and Algorithms, OOP, DBMS, Operating Systems, Computer Networks", "body"),
          Spacer(1, 1), row("Senior Secondary (RBSE)", "2023 | 80%"),
          row("Secondary (RBSE)", "2021 | 73%")]

story += section("Technical Skills")
for item in [
    "<b>Languages:</b> C++, TypeScript, JavaScript (ESNext), C, SQL",
    "<b>Frontend libraries:</b> React, Redux Toolkit, React Router, Framer Motion",
    "<b>Frontend framework and styling:</b> Next.js, Tailwind CSS",
    "<b>Backend:</b> Node.js (runtime), Express.js (framework), REST APIs, JWT, Zod",
    "<b>Databases and data access:</b> MongoDB, Mongoose",
    "<b>Tools and integrations:</b> Git, GitHub, Postman, Cloudinary, Gemini API, OpenRouter",
    "<b>Payment flows:</b> Polar checkout and subscription logic (Next.js)",
]:
    story.append(p(item, "skill"))

story += section("Projects")
story += project("DSA Club | Adaptive DSA Learning Platform", "2026",
    "Next.js, React, TypeScript, MongoDB, Mongoose, Auth.js, Tailwind CSS", [
        "Built personalized DSA study plans with daily practice missions and spaced review based on learner goals and available study time.",
        "Implemented event-based mastery tracking from independent solves, hint usage, and confidence submissions, with rebuildable progress projections and idempotent event writes.",
        "Added cross-tab learner updates using BroadcastChannel with a storage-event fallback, plus one-hour in-process caching for published curriculum data.",
    ])
story += project("Upwrite | Knowledge-First Social Publishing Platform", "2026",
    "React, TypeScript, Node.js, Express.js, MongoDB, Redux Toolkit, Gemini, OpenRouter", [
        "Structured Express APIs with route validation, controllers, services, and MongoDB models; implemented hashed refresh-token rotation, HTTP-only cookies, and session revocation.",
        "Built reader annotations with the CSS Custom Highlight API and synchronized reading progress using client timestamps to reject stale updates.",
        "Integrated article-context assistance through OpenRouter, optional Gemini fallback, and deterministic local extraction; added SHA-256 response keys with in-memory TTL caching.",
    ])
story += project("Attendance Management System", "2025",
    "Node.js, Express.js, MongoDB, WebSocket, REST APIs", [
        "Implemented attendance, class-history, and teacher-profile APIs with WebSocket updates, plus administrator heat maps and trend charts.",
    ])

story += section("Industrial Training")
story += [row("Full Stack Web Development with AI", "May-July 2026"),
          Spacer(1, 1.2), p("<b>Provider:</b> Internshala  |  Remote", "body"),
          p("Hands-on MERN training in JWT authentication, REST APIs, MongoDB, Cloudinary, AI API integration, and Git.", "body"),
          Spacer(1, 1)]
story += [bullet("Built a three-module JWT authentication flow with access/refresh rotation, bcrypt password hashing, session revocation, and security-event logging."),
          bullet("Implemented and tested 15+ Express REST endpoints with Zod validation; integrated Cloudinary, WebSocket updates, and OpenRouter/Gemini APIs in MVC-based MERN applications.")]

story += section("Achievements")
story.append(bullet('Solved 490+ problems in C++ on <link href="https://leetcode.com/u/VisheshKhandal/" color="' + ink + '">LeetCode</link>.'))

doc = SimpleDocTemplate(OUT, pagesize=A4, leftMargin=0.56*inch, rightMargin=0.56*inch,
                        topMargin=0.40*inch, bottomMargin=0.38*inch,
                        title="Vishesh Khandal - SDE Resume", author="Vishesh Khandal",
                        subject="One-page software engineering resume")
doc.build(story)
