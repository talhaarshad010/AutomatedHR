"""
PDF generation engine for offer letters.

Uses ReportLab to render a professional-looking offer letter PDF,
then uploads it to Supabase Storage and returns the storage path.
"""

from __future__ import annotations

import io
from datetime import date

from reportlab.lib import colors
from reportlab.lib.enums import TA_CENTER, TA_JUSTIFY, TA_LEFT
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import inch
from reportlab.platypus import (
    Paragraph,
    SimpleDocTemplate,
    Spacer,
    Table,
    TableStyle,
)

from .storage import upload_bytes


# ── Styles ─────────────────────────────────────────────────────────

def _build_styles() -> dict[str, ParagraphStyle]:
    """Create custom paragraph styles for the offer letter."""
    base = getSampleStyleSheet()
    return {
        "title": ParagraphStyle(
            "OfferTitle",
            parent=base["Title"],
            fontSize=22,
            leading=26,
            textColor=colors.HexColor("#1a1a2e"),
            alignment=TA_CENTER,
            spaceAfter=20,
        ),
        "heading": ParagraphStyle(
            "OfferHeading",
            parent=base["Heading2"],
            fontSize=13,
            textColor=colors.HexColor("#16213e"),
            spaceAfter=8,
        ),
        "body": ParagraphStyle(
            "OfferBody",
            parent=base["Normal"],
            fontSize=11,
            leading=16,
            textColor=colors.HexColor("#333333"),
            alignment=TA_JUSTIFY,
            spaceAfter=10,
        ),
        "label": ParagraphStyle(
            "Label",
            parent=base["Normal"],
            fontSize=10,
            textColor=colors.HexColor("#666666"),
            alignment=TA_LEFT,
        ),
        "value": ParagraphStyle(
            "Value",
            parent=base["Normal"],
            fontSize=11,
            textColor=colors.HexColor("#1a1a2e"),
            alignment=TA_LEFT,
            fontName="Helvetica-Bold",
        ),
        "footer": ParagraphStyle(
            "Footer",
            parent=base["Normal"],
            fontSize=9,
            textColor=colors.HexColor("#999999"),
            alignment=TA_CENTER,
        ),
    }


# ── Generator ──────────────────────────────────────────────────────

def _build_offer_pdf(
    candidate_name: str,
    designation: str,
    department: str,
    salary: float,
    joining_date: date,
    expiry_date: date,
) -> bytes:
    """Render an offer letter PDF and return the raw bytes."""
    buffer = io.BytesIO()
    doc = SimpleDocTemplate(
        buffer,
        pagesize=A4,
        topMargin=0.75 * inch,
        bottomMargin=0.75 * inch,
        leftMargin=inch,
        rightMargin=inch,
    )

    styles = _build_styles()
    story: list = []

    # ── Header ────────────────────────────────────────────────
    story.append(Paragraph("RECRUITO", styles["title"]))
    story.append(Paragraph("Official Offer Letter", styles["heading"]))
    story.append(Spacer(1, 20))

    # ── Greeting ──────────────────────────────────────────────
    story.append(
        Paragraph(f"Dear <b>{candidate_name}</b>,", styles["body"])
    )
    story.append(
        Paragraph(
            "We are pleased to extend you an offer of employment at Recruito. "
            "We believe your skills and experience will be an invaluable asset "
            "to our team. Below are the details of your offer:",
            styles["body"],
        )
    )
    story.append(Spacer(1, 12))

    # ── Offer details table ───────────────────────────────────
    table_data = [
        [
            Paragraph("Position", styles["label"]),
            Paragraph(designation, styles["value"]),
        ],
        [
            Paragraph("Department", styles["label"]),
            Paragraph(department, styles["value"]),
        ],
        [
            Paragraph("Annual Salary", styles["label"]),
            Paragraph(f"PKR {salary:,.2f}", styles["value"]),
        ],
        [
            Paragraph("Joining Date", styles["label"]),
            Paragraph(joining_date.strftime("%B %d, %Y"), styles["value"]),
        ],
        [
            Paragraph("Offer Expires", styles["label"]),
            Paragraph(expiry_date.strftime("%B %d, %Y"), styles["value"]),
        ],
    ]

    table = Table(table_data, colWidths=[2.2 * inch, 3.5 * inch])
    table.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (0, -1), colors.HexColor("#f0f4ff")),
                ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 8),
                ("TOPPADDING", (0, 0), (-1, -1), 8),
                ("LEFTPADDING", (0, 0), (-1, -1), 10),
                ("RIGHTPADDING", (0, 0), (-1, -1), 10),
                ("GRID", (0, 0), (-1, -1), 0.5, colors.HexColor("#dde2f1")),
                ("ROUNDEDCORNERS", [4, 4, 4, 4]),
            ]
        )
    )
    story.append(table)
    story.append(Spacer(1, 20))

    # ── Terms ─────────────────────────────────────────────────
    story.append(Paragraph("Terms &amp; Conditions", styles["heading"]))
    story.append(
        Paragraph(
            "This offer is contingent upon the successful completion of "
            "background verification and submission of all required documents. "
            "Please confirm your acceptance by signing this letter and returning "
            "it before the expiry date listed above.",
            styles["body"],
        )
    )
    story.append(Spacer(1, 30))

    # ── Signature lines ───────────────────────────────────────
    story.append(Paragraph("____________________________", styles["body"]))
    story.append(Paragraph("HR Department — Recruito", styles["label"]))
    story.append(Spacer(1, 40))
    story.append(Paragraph("____________________________", styles["body"]))
    story.append(Paragraph("Candidate Signature &amp; Date", styles["label"]))
    story.append(Spacer(1, 30))

    # ── Footer ────────────────────────────────────────────────
    story.append(
        Paragraph(
            "This is a system-generated document. "
            "For queries, contact hr@recruito.com.",
            styles["footer"],
        )
    )

    doc.build(story)
    return buffer.getvalue()


# ── Public API ─────────────────────────────────────────────────────

async def generate_offer_letter(
    candidate_name: str,
    designation: str,
    department: str,
    salary: float,
    joining_date: date,
    expiry_date: date,
) -> str:
    """Generate an offer letter PDF and upload it to Supabase Storage.

    Returns
    -------
    str
        The storage path of the uploaded PDF.
    """
    pdf_bytes = _build_offer_pdf(
        candidate_name=candidate_name,
        designation=designation,
        department=department,
        salary=salary,
        joining_date=joining_date,
        expiry_date=expiry_date,
    )

    safe_name = candidate_name.replace(" ", "_").lower()
    filename = f"offer_{safe_name}.pdf"

    storage_path = await upload_bytes(
        data=pdf_bytes,
        filename=filename,
        folder="offers",
        content_type="application/pdf",
    )

    return storage_path
