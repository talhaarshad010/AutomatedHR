import re
import logging
from typing import Dict, Tuple

logger = logging.getLogger(__name__)

class ResumeSegmenter:
    """
    A deterministic section segmenter that splits a resume into logical text blocks
    (e.g., Education, Experience, Skills) using regex heuristics on cleaned text.
    """
    def __init__(self):
        # Common header keywords mapped to standard normalized section names
        self.header_mapping = {
            'experience': r'^(?:work\s+)?experience|employment(?: history)?|work history|professional experience|career history|career|professional background|employment$',
            'education': r'^education|academic(?: background)?|qualifications|academic credentials|educational background$',
            'skills': r'^(?:key\s+|technical\s+|core\s+)?skills|competencies|technologies|proficiencies|areas of expertise|expertise$',
            'summary': r'^summary|profile|professional summary|objective|about me|executive summary|personal statement$',
            'projects': r'^projects|personal projects|academic projects|key projects|selected projects$',
            'certifications': r'^certifications|licenses|certifications\s+&\s+licenses|courses|training$',
            'languages': r'^languages$',
            'achievements': r'^achievements|awards|honors|accomplishments$',
        }
        
        # Pre-compile the regex patterns for performance
        self.compiled_headers = {
            section: re.compile(pattern, re.IGNORECASE)
            for section, pattern in self.header_mapping.items()
        }
        
        # Boundary constraints
        self.MAX_HEADER_LENGTH = 60
        self.MAX_SECTION_LINES = 80 # Prevent run-on sections from consuming the whole doc

    def segment(self, text: str) -> Dict[str, str]:
        """
        Scans text sequentially and splits it into a dictionary of sections.
        Handles boundary limits and gracefully falls back if no headers are found.
        """
        if not text or not text.strip():
            logger.warning("Empty text passed to segmenter.")
            return {}

        sections = {}
        # Assume the start of the resume (before any header) is a summary/contact block
        current_section = "contact_or_summary"
        current_content = []
        
        lines = text.split('\n')
        lines_in_current_section = 0
        headers_found = 0

        for line in lines:
            cleaned_line = line.strip()
            if not cleaned_line:
                # Still add blank lines to preserve internal spacing of a section
                current_content.append(line)
                continue

            is_header, section_name = self._identify_header(cleaned_line)
            
            if is_header:
                headers_found += 1
                # Save the accumulated content of the previous section
                self._append_to_section(sections, current_section, "\n".join(current_content))
                
                # Reset for the new section
                current_section = section_name
                current_content = []
                lines_in_current_section = 0
            else:
                # Add line to current section
                current_content.append(line)
                lines_in_current_section += 1
                
                # CRUCIAL BOUNDARY CHECK: 
                # If a section grows uncontrollably (e.g., > 80 lines), it usually means we missed 
                # a malformed header, or the document is one giant block. We artificially split it 
                # to prevent downstream ML pipelines from choking on massive payloads.
                if lines_in_current_section >= self.MAX_SECTION_LINES:
                    logger.warning(f"Boundary check triggered: Section '{current_section}' exceeded {self.MAX_SECTION_LINES} lines.")
                    self._append_to_section(sections, current_section, "\n".join(current_content))
                    
                    # Continue under a continuation suffix
                    current_section = f"{current_section}_continued"
                    current_content = []
                    lines_in_current_section = 0

        # Save any remaining content from the loop
        self._append_to_section(sections, current_section, "\n".join(current_content))

        # FALLBACK LOGIC
        # If no standard headers were identified, the resume might be heavily stylized,
        # lacking standard headers, or malformed. Apply heuristic fallback.
        if headers_found == 0:
            logger.warning("No clear headers found in document. Applying fallback segmentation.")
            sections = self._fallback_segmentation(text)

        # Cleanup: remove completely empty sections that might have been created
        return {k: v.strip() for k, v in sections.items() if v.strip()}
        
    def _identify_header(self, line: str) -> Tuple[bool, str]:
        """
        Analyzes a line to determine if it acts as a section header.
        Returns a tuple of (is_header, standard_section_name).
        """
        # Heuristic 1: Headers are rarely long sentences.
        if len(line) > self.MAX_HEADER_LENGTH:
            return False, ""
            
        # Strip list markers just in case a header looks like "- EDUCATION"
        clean_line = re.sub(r'^[\-\*•\s]+', '', line).strip()
        
        # Heuristic 2: Headers usually don't end in punctuation like periods or commas.
        if clean_line.endswith('.') or clean_line.endswith(','):
            return False, ""
        
        # Check against pre-compiled regex patterns
        for section, pattern in self.compiled_headers.items():
            if pattern.search(clean_line):
                return True, section
                
        return False, ""

    def _append_to_section(self, sections: Dict[str, str], section_name: str, content: str):
        """
        Helper to append content safely. If a resume has duplicate headers 
        (e.g., two "Experience" headers), it concatenates them rather than overwriting.
        """
        content = content.strip()
        if not content:
            return
            
        if section_name in sections:
            sections[section_name] += "\n\n" + content
        else:
            sections[section_name] = content

    def _fallback_segmentation(self, text: str) -> Dict[str, str]:
        """
        Fallback logic for unstructured resumes. 
        Splits by double newlines into blocks, assigning the first to 'summary' 
        and grouping the rest under a general 'unstructured_content' tag.
        """
        # Split by empty lines
        chunks = re.split(r'\n\s*\n', text)
        sections = {}
        
        for i, chunk in enumerate(chunks):
            chunk = chunk.strip()
            if not chunk:
                continue
                
            # Naive assignment: top block is likely contact info / summary
            if i == 0:
                self._append_to_section(sections, "contact_or_summary", chunk)
            else:
                self._append_to_section(sections, "unstructured_content", chunk)
                
        return sections
