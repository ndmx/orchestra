"""
Scenarios: orchestration as data.

A scenario declares the cast, routing policy, and a sequence of steps (phases,
speakers, prompts) — the show format. The generic ScenarioEngine runs any scenario;
`podcast_panel` reproduces the original hardcoded flow, `chat_1on1` is a plain
single-agent conversation, and new formats are new YAML files, not new code.

Speaker directives:
  <name>      an explicit cast member
  "@routed"   chosen by the routing policy (records state.opener)
  "@others"   remaining cast (minus moderator/excludes/opener), up to `max`
  "@closer"   first of `closer_priority` that isn't the opener
"""

from dataclasses import dataclass, field
from importlib import resources
from pathlib import Path
from typing import Optional

import yaml


@dataclass
class Step:
    phase: str
    speaker: str
    prompt: str = "{user_input}"
    said_by: str = "previous"          # guest | previous | moderator | <name>
    candidates: list[str] = field(default_factory=list)   # for @routed
    exclude: list[str] = field(default_factory=list)      # for @others
    max_speakers: int = 2                                 # for @others
    parallel: bool = False
    closer_priority: list[str] = field(default_factory=list)
    background: bool = False
    timeout: float = 5.0
    context_override: Optional[str] = None


@dataclass
class Scenario:
    name: str
    description: str
    cast: list[str]
    moderator: Optional[str]
    routing: str                        # "llm" | "keyword"
    steps: list[Step]
    blind: bool = False                 # hide model provenance until the reveal

    @classmethod
    def from_dict(cls, data: dict) -> "Scenario":
        steps = []
        for raw in data.get("steps", []):
            raw = dict(raw)
            speaker = raw.pop("speaker", None) or raw.pop("speakers", None)
            if not speaker:
                raise ValueError(f"Scenario step missing speaker: {raw}")
            steps.append(Step(
                phase=raw.pop("phase", "exploration"),
                speaker=speaker,
                prompt=raw.pop("prompt", "{user_input}"),
                said_by=raw.pop("said_by", "previous"),
                candidates=raw.pop("candidates", []),
                exclude=raw.pop("exclude", []),
                max_speakers=raw.pop("max", 2),
                parallel=raw.pop("parallel", False),
                closer_priority=raw.pop("closer_priority", []),
                background=raw.pop("background", False),
                timeout=raw.pop("timeout", 5.0),
                context_override=raw.pop("context_override", None),
            ))
        return cls(
            name=data["name"],
            description=data.get("description", ""),
            cast=list(data["cast"]),
            moderator=data.get("moderator"),
            routing=data.get("routing", "keyword"),
            steps=steps,
            blind=data.get("blind", False),
        )

    @classmethod
    def from_yaml(cls, path: Path | str) -> "Scenario":
        with open(path, "r", encoding="utf-8") as f:
            return cls.from_dict(yaml.safe_load(f))

    @classmethod
    def builtin(cls, name: str) -> "Scenario":
        """Load a scenario shipped with orchestra_core (scenarios/<name>.yaml)."""
        ref = resources.files("orchestra_core") / "scenarios" / f"{name}.yaml"
        with resources.as_file(ref) as path:
            if not Path(path).exists():
                available = sorted(
                    p.name.removesuffix(".yaml")
                    for p in (resources.files("orchestra_core") / "scenarios").iterdir()
                    if p.name.endswith(".yaml")
                )
                raise ValueError(f"Unknown scenario '{name}'. Available: {available}")
            return cls.from_yaml(path)


def load_scenario(scenario: "str | Scenario") -> Scenario:
    if isinstance(scenario, Scenario):
        return scenario
    if isinstance(scenario, str) and (scenario.endswith(".yaml") or "/" in scenario):
        return Scenario.from_yaml(scenario)
    return Scenario.builtin(scenario)
