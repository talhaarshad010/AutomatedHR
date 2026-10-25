import os
import logging

logger = logging.getLogger(__name__)

# Basic attempt to load .env manually if python-dotenv isn't installed
# Though ideally, pip install python-dotenv is preferred.
try:
    from dotenv import load_dotenv
    load_dotenv()
except ImportError:
    env_path = os.path.join(os.path.dirname(os.path.dirname(__file__)), '.env')
    if os.path.exists(env_path):
        with open(env_path, 'r') as f:
            for line in f:
                if line.strip() and not line.startswith('#'):
                    key, value = line.strip().split('=', 1)
                    os.environ[key] = value

def get_scoring_weights(is_entry_level: bool = False) -> dict:
    """
    Returns scoring weights.
    If is_entry_level is True (JD requires 0 years of experience), it favors Skills.
    If False, it heavily favors Semantic Experience Context (like an LLM).
    """
    try:
        if is_entry_level:
            # Fresh candidates don't have experience, so we judge them on Skills and Education
            weights = {
                "skills": 0.50,
                "experience_context": 0.30,
                "years": 0.00,
                "education": 0.20
            }
        else:
            # Experienced candidates should be judged heavily on Semantic Experience (LLM style)
            weights = {
                "skills": 0.30,
                "experience_context": 0.50,
                "years": 0.10,
                "education": 0.10
            }
            
        # Normalize in case they don't exactly sum to 1.0 due to user error
        total = sum(weights.values())
        if total == 0:
            raise ValueError("All weights cannot be zero.")
            
        return {k: v / total for k, v in weights.items()}
    except Exception as e:
        logger.error(f"Error loading weights, using defaults: {e}")
        return {
            "skills": 0.30,
            "experience_context": 0.50,
            "years": 0.10,
            "education": 0.10
        }
