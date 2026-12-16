"""Patient dialogue using the private locally hosted model."""
import logging
import os
from threading import BoundedSemaphore

import httpx

from .content import CASE
from .providers import FixturePatient

logger = logging.getLogger(__name__)
slot = BoundedSemaphore(1)
FACTS = {fact['id']: fact['text'] for fact in CASE['facts']}
PATIENT_CONTEXT = """You are Alex Morgan, 34, a fictional patient attending a clinic.
Speak naturally in first person, briefly, like a patient talking to a clinician.
Your established background: """ + ' '.join(FACTS.values()) + """
Answer the learner's question conversationally. If a detail is not in your background, say you don't know or don't remember.
"""

def patient_reply(question: str, history: list[dict] | None = None) -> tuple[str, list[str], str]:
    import re
    text = question.casefold()
    if re.search(r"\b(menstr\w*|periods?|pregnan\w*|cycle|uterus|ovari\w*)\b", text):
        return "I don't have menstrual periods.", [], 'case_rules'
    if re.search(r"\b(blood|bleed\w*|stools?|bowel|gastrointestinal|rectal)\b", text):
        return FACTS['bleeding'], ['bleeding'], 'case_rules'
    reply, facts = FixturePatient().respond(question)
    if facts or 'not sure' not in reply.casefold():
        return reply, facts, 'case_rules'
    return "I'm not sure about that. Could you ask me another way?", [], 'case_rules'
