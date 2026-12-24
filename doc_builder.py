"""Document builder module for MARIS (Word .docx, Excel .xlsx, PowerPoint .pptx, PDF .pdf)."""

from __future__ import annotations

import re
from datetime import datetime
from pathlib import Path
from typing import Any

from docx import Document as DocxDocument
from fpdf import FPDF
from openpyxl import Workbook
from openpyxl.styles import Alignment, Font, PatternFill
from openpyxl.utils import get_column_letter
from pptx import Presentation
from pptx.util import Inches, Pt


_VALID_FORMATS = {"docx", "xlsx", "pptx", "pdf"}


def _safe_filename(name: str, ext: str) -> str:
    stem = Path(name or "document").stem
    stem = re.sub(r"[^A-Za-z0-9._-]+", "_", stem).strip("._-") or "maris_document"
    ts = datetime.now().strftime("%Y%m%d_%H%M%S")
    return f"{stem}_{ts}.{ext}"


def _pdf_safe_text(text: Any) -> str:
    """Normalize common Unicode punctuation so built-in Helvetica renders without encoding errors."""
    s = str(text or "")
    replacements = {
        "\u2014": "-",
        "\u2013": "-",
        "\u2018": "'",
        "\u2019": "'",
        "\u201c": '"',
        "\u201d": '"',
        "\u2022": "*",
        "\u2026": "...",
        "\u00a0": " ",
        "\u20b1": "PHP ",
    }
    for k, v in replacements.items():
        s = s.replace(k, v)
    return s.encode("latin-1", errors="replace").decode("latin-1")


def _build_docx(spec: dict, out_path: Path) -> None:
    doc = DocxDocument()
    title = str(spec.get("title") or "MARIS Document").strip()
    doc.add_heading(title, level=0)

    subtitle = str(spec.get("subtitle") or "").strip()
    if subtitle:
        p = doc.add_paragraph(subtitle)
        p.runs[0].italic = True

    for sec in spec.get("sections") or []:
        if not isinstance(sec, dict):
            doc.add_paragraph(str(sec))
            continue
        heading = str(sec.get("heading") or "").strip()
        if heading:
            doc.add_heading(heading, level=1)
        for para in sec.get("paragraphs") or []:
            if str(para).strip():
                doc.add_paragraph(str(para).strip())
        body = str(sec.get("body") or "").strip()
        if body:
            for line in body.splitlines():
                if line.strip():
                    doc.add_paragraph(line.strip())
        for bullet in sec.get("bullets") or []:
            if str(bullet).strip():
                doc.add_paragraph(str(bullet).strip(), style="List Bullet")

        tbl = sec.get("table")
        if isinstance(tbl, dict):
            headers = tbl.get("headers") or []
            rows = tbl.get("rows") or []
            if headers or rows:
                cols = len(headers) if headers else max((len(r) for r in rows), default=1)
                table = doc.add_table(rows=0, cols=cols)
                table.style = "Table Grid"
                if headers:
                    hdr_cells = table.add_row().cells
                    for idx, h in enumerate(headers[:cols]):
                        hdr_cells[idx].text = str(h)
                        for run in hdr_cells[idx].paragraphs[0].runs:
                            run.bold = True
                for r in rows:
                    row_cells = table.add_row().cells
                    for idx in range(cols):
                        val = r[idx] if idx < len(r) else ""
                        row_cells[idx].text = str(val)
                doc.add_paragraph("")

    doc.save(str(out_path))


def _build_xlsx(spec: dict, out_path: Path) -> None:
    wb = Workbook()
    sheets = spec.get("sheets") or []
    if not sheets:
        sheets = [{
            "name": str(spec.get("title") or "Sheet1")[:31],
            "headers": spec.get("headers") or ["Item", "Value"],
            "rows": spec.get("rows") or [],
        }]

    header_font = Font(bold=True, color="FFFFFF")
    header_fill = PatternFill(start_color="1D5F99", end_color="1D5F99", fill_type="solid")

    for s_idx, sh in enumerate(sheets):
        ws = wb.active if s_idx == 0 else wb.create_sheet()
        ws.title = re.sub(r"[\\/*?:\[\]]+", "_", str(sh.get("name") or f"Sheet{s_idx + 1}"))[:31] or f"Sheet{s_idx + 1}"

        headers = sh.get("headers") or []
        rows = sh.get("rows") or []
        row_offset = 1

        if headers:
            for c_idx, h in enumerate(headers, start=1):
                cell = ws.cell(row=1, column=c_idx, value=str(h))
                cell.font = header_font
                cell.fill = header_fill
                cell.alignment = Alignment(horizontal="center", vertical="center")
            row_offset = 2

        for r_idx, row_vals in enumerate(rows, start=row_offset):
            for c_idx, val in enumerate(row_vals, start=1):
                cell = ws.cell(row=r_idx, column=c_idx)
                if isinstance(val, str) and val.strip().startswith("="):
                    cell.value = val.strip()
                else:
                    cell.value = val

        # Auto-adjust column widths
        for col in ws.columns:
            col_letter = get_column_letter(col[0].column)
            max_len = 0
            for c in col:
                v = str(c.value or "")
                if v.startswith("="):
                    v = "123456.78"
                max_len = max(max_len, len(v))
            ws.column_dimensions[col_letter].width = min(max(max_len + 4, 12), 45)

    wb.save(str(out_path))


def _build_pptx(spec: dict, out_path: Path) -> None:
    prs = Presentation()
    prs.slide_width = Inches(13.333)
    prs.slide_height = Inches(7.5)

    # Title slide
    title_slide = prs.slides.add_slide(prs.slide_layouts[0])
    title_slide.shapes.title.text = str(spec.get("title") or "MARIS Presentation")
    if len(title_slide.placeholders) > 1:
        title_slide.placeholders[1].text = str(spec.get("subtitle") or f"Prepared by MARIS · {datetime.now().strftime('%Y-%m-%d')}")

    slides_data = spec.get("slides") or []
    if not slides_data and spec.get("sections"):
        for sec in spec["sections"]:
            if isinstance(sec, dict):
                slides_data.append({
                    "title": sec.get("heading") or "Section",
                    "bullets": sec.get("bullets") or sec.get("paragraphs") or ([sec.get("body")] if sec.get("body") else []),
                })

    for sl in slides_data:
        slide = prs.slides.add_slide(prs.slide_layouts[1])
        slide.shapes.title.text = str(sl.get("title") or "Slide")
        tf = slide.placeholders[1].text_frame
        tf.clear()
        bullets = [str(b).strip() for b in (sl.get("bullets") or []) if str(b).strip()]
        if not bullets and sl.get("body"):
            bullets = [line.strip() for line in str(sl["body"]).splitlines() if line.strip()]
        for idx, b in enumerate(bullets):
            p = tf.paragraphs[0] if idx == 0 else tf.add_paragraph()
            p.text = b
            p.level = 0
            p.font.size = Pt(20)

    prs.save(str(out_path))


def _build_pdf(spec: dict, out_path: Path) -> None:
    pdf = FPDF()
    pdf.set_auto_page_break(auto=True, margin=15)
    pdf.add_page()

    title = _pdf_safe_text(spec.get("title") or "MARIS Document")
    pdf.set_font("Helvetica", "B", 18)
    pdf.multi_cell(0, 10, title)
    pdf.ln(2)

    subtitle = _pdf_safe_text(spec.get("subtitle") or "")
    if subtitle:
        pdf.set_font("Helvetica", "I", 11)
        pdf.multi_cell(0, 7, subtitle)
        pdf.ln(3)

    for sec in spec.get("sections") or []:
        if not isinstance(sec, dict):
            pdf.set_font("Helvetica", "", 11)
            pdf.multi_cell(0, 6, _pdf_safe_text(sec))
            pdf.ln(2)
            continue

        heading = _pdf_safe_text(sec.get("heading") or "")
        if heading:
            pdf.set_font("Helvetica", "B", 13)
            pdf.multi_cell(0, 8, heading)
            pdf.ln(1)

        pdf.set_font("Helvetica", "", 11)
        for para in sec.get("paragraphs") or []:
            txt = _pdf_safe_text(para).strip()
            if txt:
                pdf.multi_cell(0, 6, txt)
                pdf.ln(2)

        body = _pdf_safe_text(sec.get("body") or "").strip()
        if body:
            for line in body.splitlines():
                if line.strip():
                    pdf.multi_cell(0, 6, line.strip())
            pdf.ln(2)

        for bullet in sec.get("bullets") or []:
            txt = _pdf_safe_text(bullet).strip()
            if txt:
                pdf.multi_cell(0, 6, f"  - {txt}")
        if sec.get("bullets"):
            pdf.ln(2)

        tbl = sec.get("table")
        if isinstance(tbl, dict):
            headers = [_pdf_safe_text(h) for h in (tbl.get("headers") or [])]
            rows = [[_pdf_safe_text(c) for c in r] for r in (tbl.get("rows") or [])]
            if headers or rows:
                pdf.ln(1)
                with pdf.table(
                    borders_layout="ALL",
                    cell_fill_color=(240, 245, 252),
                    cell_fill_mode="ROWS",
                    line_height=7,
                    width=pdf.epw,
                ) as table:
                    if headers:
                        pdf.set_font("Helvetica", "B", 10)
                        hdr_row = table.row()
                        for h in headers:
                            hdr_row.cell(h)
                    pdf.set_font("Helvetica", "", 10)
                    col_count = len(headers) if headers else max((len(r) for r in rows), default=1)
                    for r in rows:
                        row_obj = table.row()
                        for idx in range(col_count):
                            row_obj.cell(r[idx] if idx < len(r) else "")
                pdf.ln(3)

    pdf.output(str(out_path))


def format_size(num_bytes: int) -> str:
    if num_bytes < 1024:
        return f"{num_bytes} B"
    if num_bytes < 1024 * 1024:
        return f"{num_bytes / 1024:.1f} KB"
    return f"{num_bytes / (1024 * 1024):.2f} MB"


def build_document(spec: dict, output_dir: Path) -> dict:
    """Build a docx/xlsx/pptx/pdf file from a structured spec and return file metadata."""
    output_dir.mkdir(parents=True, exist_ok=True)
    fmt = str(spec.get("format") or "docx").strip().lower().lstrip(".")
    if fmt not in _VALID_FORMATS:
        raise ValueError(f"Unsupported document format: {fmt}")

    fname = _safe_filename(str(spec.get("filename") or spec.get("title") or "maris_document"), fmt)
    out_path = output_dir / fname

    if fmt == "docx":
        _build_docx(spec, out_path)
    elif fmt == "xlsx":
        _build_xlsx(spec, out_path)
    elif fmt == "pptx":
        _build_pptx(spec, out_path)
    elif fmt == "pdf":
        _build_pdf(spec, out_path)

    size_bytes = out_path.stat().st_size
    return {
        "filename": fname,
        "format": fmt,
        "size_bytes": size_bytes,
        "size_label": format_size(size_bytes),
        "url": f"/api/files/download/{fname}",
    }
