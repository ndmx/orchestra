"""Validated, machine-local workspace preferences."""

import json
import os
from pathlib import Path
from tempfile import NamedTemporaryFile
from typing import Literal, get_args

from pydantic import BaseModel, ConfigDict, Field, model_validator

Control = Literal["view", "look", "scenario", "cast", "replies", "images", "record", "voices", "mic"]
CONTROLS = get_args(Control)


class Workspace(BaseModel):
    model_config = ConfigDict(extra="forbid")

    order: list[Control] = Field(default_factory=lambda: list(CONTROLS), max_length=len(CONTROLS))
    hidden: list[Control] = Field(default_factory=list, max_length=len(CONTROLS))

    @model_validator(mode="after")
    def validate_controls(self):
        if set(self.order) != set(CONTROLS) or len(self.order) != len(CONTROLS):
            raise ValueError("Order must contain each workspace control exactly once.")
        if len(self.hidden) != len(set(self.hidden)):
            raise ValueError("Hidden controls must be unique.")
        if "record" in self.hidden:
            raise ValueError("Recording controls must stay visible.")
        return self


def read_workspace(path: Path) -> Workspace:
    try:
        return Workspace.model_validate_json(path.read_text(encoding="utf-8"))
    except (FileNotFoundError, ValueError):
        return Workspace()


def write_workspace(path: Path, workspace: Workspace) -> None:
    with NamedTemporaryFile(mode="w", encoding="utf-8", dir=path.parent, delete=False) as stream:
        temporary = Path(stream.name)
        try:
            json.dump(workspace.model_dump(mode="json"), stream, indent=2)
            stream.close()
            os.replace(temporary, path)
        finally:
            temporary.unlink(missing_ok=True)
