from typing import List, Dict, Any, Optional
from pydantic import BaseModel, Field

# ==========================================
# STRICT PYDANTIC SCHEMAS FOR JOB DESCRIPTION
# ==========================================

class JDContactSchema(BaseModel):
    email: Optional[str] = None
    phone: Optional[str] = None
    linkedin: Optional[str] = None
    github: Optional[str] = None
    websites: List[str] = Field(default_factory=list)
    location: Optional[str] = None

class JDExperienceSchema(BaseModel):
    company: Optional[str] = None
    designation: Optional[str] = None
    start_date: Optional[str] = None
    end_date: Optional[str] = None
    duration_months: Optional[int] = None
    description: Optional[str] = None

class JDEducationSchema(BaseModel):
    college: Optional[str] = None
    degree: Optional[str] = None
    major: Optional[str] = None
    graduation_year: Optional[str] = None

class ParsedJDSchema(BaseModel):
    name: Optional[str] = None  # Equivalent to Job Title
    contact: JDContactSchema = Field(default_factory=JDContactSchema)
    skills: List[str] = Field(default_factory=list)
    experience: List[JDExperienceSchema] = Field(default_factory=list)
    education: List[JDEducationSchema] = Field(default_factory=list)
    projects: List[str] = Field(default_factory=list)
    certifications: List[str] = Field(default_factory=list)
    languages: List[str] = Field(default_factory=list)
    soft_skills: List[str] = Field(default_factory=list)
    awards: List[str] = Field(default_factory=list)
    raw_entities: List[Dict[str, Any]] = Field(default_factory=list)
    
    # Specific JD Fields for Filtering
    minimum_years_experience: Optional[int] = None
    mandatory_degree: Optional[str] = None
    preferred_degree: Optional[str] = None
