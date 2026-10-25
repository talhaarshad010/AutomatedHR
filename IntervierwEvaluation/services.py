import json
from google import genai
from google.genai import types
from config import GEMINI_API_KEY
from prompts import SYSTEM_PROMPT_TECHNICAL, SYSTEM_PROMPT_BEHAVIORAL
from models import TechnicalEvaluationResponse, BehavioralEvaluationResponse

# Initialize the Gemini API client
client = None
if GEMINI_API_KEY and GEMINI_API_KEY != "your_api_key_here":
    client = genai.Client(api_key=GEMINI_API_KEY)

# Define the models we want to use
# gemini-3.5-flash is generally fast enough, but gemini-3.5-pro is better for complex reasoning.
MODEL_NAME = 'gemini-3.5-flash'

def get_technical_evaluation(job_role: str, transcript: str) -> dict:
    if not client:
        return {"error": "API Key not configured."}

    user_prompt = f"""
    Please evaluate the following interview transcript based on your system instructions. 
    
    Job Role / Context: {job_role}
    
    Here is the transcript:
    \"\"\"
    {transcript}
    \"\"\"
    """

    try:
        response = client.models.generate_content(
            model=MODEL_NAME,
            contents=user_prompt,
            config=types.GenerateContentConfig(
                system_instruction=SYSTEM_PROMPT_TECHNICAL,
                response_mime_type="application/json",
                response_schema=TechnicalEvaluationResponse,
                temperature=0.0,
                top_k=1,
                top_p=0.1
            )
        )
        # Parse the JSON string into a Python dictionary
        result = json.loads(response.text)
        return result
    except Exception as e:
        raw = response.text if 'response' in locals() and hasattr(response, 'text') else None
        return {"error": str(e), "raw_response": raw}


def get_behavioral_evaluation(transcript: str) -> dict:
    if not client:
        return {"error": "API Key not configured."}

    user_prompt = f"""
    Transcript:
    \"\"\"
    {transcript}
    \"\"\"
    """

    try:
        response = client.models.generate_content(
            model=MODEL_NAME,
            contents=user_prompt,
            config=types.GenerateContentConfig(
                system_instruction=SYSTEM_PROMPT_BEHAVIORAL,
                response_mime_type="application/json",
                response_schema=BehavioralEvaluationResponse,
                temperature=0.0,
                top_k=1,
                top_p=0.1
            )
        )
        result = json.loads(response.text)
        return result
    except Exception as e:
        raw = response.text if 'response' in locals() and hasattr(response, 'text') else None
        return {"error": str(e), "raw_response": raw}
