from api.patient_model import patient_reply

def test_patient_responses_are_consistent():
    response, facts, _ = patient_reply("What stage is your menstrual cycle?")
    assert "don't have menstrual periods" in response
    assert facts == []
    response, facts, _ = patient_reply("Have you noticed blood in your stool?")
    assert "blood" in response and facts == ['bleeding']
    response, facts, _ = patient_reply("When did the tiredness begin?")
    assert "two months" in response and facts == ['timeline']
