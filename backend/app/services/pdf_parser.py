import os
import re
import uuid
import pdfplumber
from typing import List, Dict, Tuple, Any

def table_to_markdown(table: List[List[str]]) -> str:
    """
    Converts a 2D list (table) extracted from a PDF page into a Markdown table string.
    """
    if not table or not any(table):
        return ""
        
    # Clean cells: replace None with empty string, strip whitespace, remove newlines
    cleaned_table = []
    for row in table:
        cleaned_row = []
        for cell in row:
            if cell is None:
                cleaned_row.append("")
            else:
                # Remove nested newlines and strip
                cleaned_row.append(str(cell).replace("\n", " ").strip())
        cleaned_table.append(cleaned_row)
        
    # If the first row is empty, discard or mock headers
    headers = cleaned_table[0]
    num_cols = len(headers)
    
    # Construct Markdown
    md_lines = []
    # Header row
    md_lines.append("| " + " | ".join(headers) + " |")
    # Separator row
    md_lines.append("| " + " | ".join(["---"] * num_cols) + " |")
    # Data rows
    for row in cleaned_table[1:]:
        # Ensure row matches number of columns
        if len(row) < num_cols:
            row.extend([""] * (num_cols - len(row)))
        elif len(row) > num_cols:
            row = row[:num_cols]
        md_lines.append("| " + " | ".join(row) + " |")
        
    return "\n" + "\n".join(md_lines) + "\n"

class PDFLayoutParser:
    @staticmethod
    def parse_pdf(file_path: str, tenant_id: str) -> Tuple[List[Dict[str, Any]], List[Dict[str, Any]]]:
        """
        Parses a PDF dynamically to extract structural Parent Chunks and Child Chunks.
        Detects section headers using font sizes and extracts tables into Markdown.
        
        Returns:
            parent_chunks: List of dictionaries with keys: id, text, header, document_name, tenant_id
            child_chunks: List of dictionaries with keys: id, text, parent_id, metadata
        """
        document_name = os.path.basename(file_path)
        parent_chunks = []
        child_chunks = []
        
        sections = []  # List of tuples: (header_name, list of lines/content)
        current_section_header = "Document Start"
        current_section_lines = []
        
        # Open PDF
        with pdfplumber.open(file_path) as pdf:
            # 1. First Pass: collect fonts and determine standard size to spot headers
            all_sizes = []
            for page in pdf.pages[:5]:  # sample first 5 pages for sizes
                for char in page.chars:
                    if 'size' in char:
                        all_sizes.append(round(float(char['size']), 1))
            
            # Median size calculation
            median_size = 10.0
            if all_sizes:
                sorted_sizes = sorted(all_sizes)
                median_size = sorted_sizes[len(sorted_sizes) // 2]
            
            # Threshold for header size (e.g. 1.25x larger than median font size)
            header_threshold = median_size * 1.2
            
            # 2. Parse page by page
            for page_num, page in enumerate(pdf.pages, start=1):
                # A. Extract tables
                tables = page.extract_tables()
                md_tables = []
                for table in tables:
                    md_table = table_to_markdown(table)
                    if md_table:
                        md_tables.append(md_table)
                
                # B. Extract words with layout info
                words = page.extract_words()
                if not words:
                    continue
                
                # Group words into lines based on vertical top coordinates
                # Rounding top coordinates to group words on the same line
                lines_dict = {}
                for w in words:
                    top_rounded = round(float(w['top']), 0)
                    # Group words within 3 units vertically
                    found = False
                    for existing_top in lines_dict.keys():
                        if abs(existing_top - top_rounded) <= 3:
                            lines_dict[existing_top].append(w)
                            found = True
                            break
                    if not found:
                        lines_dict[top_rounded] = [w]
                
                # Sort lines vertically from top to bottom
                sorted_tops = sorted(lines_dict.keys())
                
                for top in sorted_tops:
                    line_words = sorted(lines_dict[top], key=lambda x: float(x['x0']))
                    line_text = " ".join([w['text'] for w in line_words]).strip()
                    
                    if not line_text:
                        continue
                        
                    # Calculate average font size of the line using char mappings
                    try:
                        line_chars = [c for c in page.chars if abs(round(float(c['top']), 0) - top) <= 3]
                        char_sizes = [float(c['size']) for c in line_chars if 'size' in c]
                        avg_size = sum(char_sizes) / len(char_sizes) if char_sizes else median_size
                    except Exception:
                        avg_size = median_size
                    
                    # Detect if line is a header
                    is_header = False
                    # Rule 1: Font size is larger than threshold
                    if avg_size >= header_threshold:
                        is_header = True
                    # Rule 2: Explicit pattern match like "Article IV", "Section 1.2", "Exhibit B", "1. INTRODUCTION"
                    elif re.match(r'^(Article|Section|Exhibit|Schedule|Part)\s+[IVX0-9A-Z]+', line_text, re.IGNORECASE):
                        is_header = True
                    elif re.match(r'^[0-9]+\.[0-9]*\s+[A-Z]', line_text):
                        is_header = True
                        
                    # Length check (headers shouldn't be super long paragraphs)
                    if len(line_text) > 80:
                        is_header = False
                        
                    if is_header:
                        # Flush current section
                        if current_section_lines or current_section_header != "Document Start":
                            sections.append((current_section_header, "\n".join(current_section_lines)))
                        current_section_header = line_text
                        current_section_lines = []
                    else:
                        current_section_lines.append(line_text)
                        
                # Add extracted markdown tables to the section
                for md_table in md_tables:
                    current_section_lines.append(md_table)
            
            # Flush final section
            if current_section_lines or current_section_header != "Document Start":
                sections.append((current_section_header, "\n".join(current_section_lines)))
                
        # 3. Create Parent Chunks from Sections
        for i, (header, text) in enumerate(sections):
            if not text.strip():
                continue
                
            parent_id = f"parent_{uuid.uuid4().hex[:8]}"
            parent_chunks.append({
                "id": parent_id,
                "text": f"### {header}\n{text}",
                "header": header,
                "document_name": document_name,
                "tenant_id": tenant_id
            })
            
            # 4. Split Parent Chunks into Child Chunks
            # Approximate child token sizes (~200 tokens is roughly 1000 characters or 150-200 words)
            words_in_text = text.split()
            chunk_word_size = 180
            overlap_word_size = 30
            
            j = 0
            while j < len(words_in_text):
                chunk_words = words_in_text[j:j+chunk_word_size]
                child_text = f"Context: {header}\n\n" + " ".join(chunk_words)
                child_id = f"child_{uuid.uuid4().hex[:8]}"
                
                child_chunks.append({
                    "id": child_id,
                    "text": child_text,
                    "parent_id": parent_id,
                    "metadata": {
                        "tenant_id": tenant_id,
                        "parent_id": parent_id,
                        "parent_text": f"### {header}\n{text}",
                        "document_name": document_name,
                        "header": header
                    }
                })
                
                j += (chunk_word_size - overlap_word_size)
                if len(words_in_text) - j <= overlap_word_size:
                    break
                    
        return parent_chunks, child_chunks
