# Synthetic test-only PDF. No personal data.
from reportlab.pdfgen import canvas
from reportlab.lib.pagesizes import A4
import sys
c=canvas.Canvas(sys.argv[1],pagesize=A4)
def line(text,y,size=12):
    c.setFont("Helvetica",size)
    c.drawString(48,y,text)
line("Fictional Candidate",790,22)
line("Operations Analyst",760,14)
line("Experience",710,18)
line("Analyst",685)
line("Example Company",665)
line("Jan 2022 - Jun 2024",645)
line("• Reviewed reports",625)
line("Page 1 of 2",35,10)
c.showPage()
line("• Prepared Page 1 of 2 of the manual",790)
line("Page 2 of 2",35,10)
c.save()
