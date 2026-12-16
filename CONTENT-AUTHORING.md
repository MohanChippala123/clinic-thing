# Content authoring and review

The initial private fixture lives in `api/content.py`. Replace or expand draft material only with original or properly licensed synthetic content. Never use real patient records.

Each case needs stable case/version, adult opening presentation with units, authored facts and disclosure topics, explicit available/unavailable actions, diagnosis options containing its expected answer, authored management options, and rubric criteria. Results remain unavailable when absent; never substitute generic normal findings. A change to case meaning or assessment rules requires a new case/rubric version and migration strategy for historical attempts.

The current integrity command is:

```sh
python -m api.content
```

It checks duplicate IDs in the current fixture collections, presence of the expected diagnosis option, valid action kinds/results, nonempty fact terms, positive rubric weights, dangling rubric fact/action targets, and required human identity/date for reviewed status. It does not yet provide full schema-driven multi-case authoring, dangling source validation, or compatibility migration. Extend these checks before adding reviewed fixtures or multiple versions.

A qualified human reviewer must independently assess clinical content, numeric units and ranges, disclosure behavior, diagnosis choices, management options, rubric rules, and references. Record explicit reviewer identity, date, source/version, scope of approval, and case/rubric version. Do not set reviewed status automatically after tests or AI review. The current fixture remains draft. The validator requires identity/date when reviewed status is selected, but it cannot establish reviewer qualifications or approval; a human review workflow and durable provenance must precede publishing approved content.

Current fixture intent: timeline and bleeding facts provide history targets; general examination provides a limited authored observation; CBC and ferritin support a targeted evidence exercise; TSH provides an authored alternative investigation; imaging demonstrates explicit unavailability. Plan options exercise follow-up and investigation of cause without suggesting medication doses. The fixture is closed-world, not an exhaustive clinical differential or guideline pathway.
