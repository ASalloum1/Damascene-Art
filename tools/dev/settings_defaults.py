"""Prints the defaults an AI service's app/config.py gives its settings, as JSON.

    python3 -I tools/dev/settings_defaults.py ai-services/<service>/app/config.py

It reads the source with `ast` and never imports it, so it needs neither the service's
dependencies nor its .env. It finds `os.getenv("NAME", default)` calls and the fields of
pydantic settings classes (`name: type = default`, `Field(default, validation_alias="NAME")`).
Keys are environment variable names (pydantic matches them case-insensitively, so field
names are upper-cased). Paths built as `BASE_DIR / "a" / "b"` come out relative to the
service folder. Defaults that are not constants are left out.
"""
import ast
import json
import posixpath
import sys

OPERATORS = {
    ast.Add: lambda a, b: a + b,
    ast.Sub: lambda a, b: a - b,
    ast.Mult: lambda a, b: a * b,
    ast.FloorDiv: lambda a, b: a // b,
    ast.Pow: lambda a, b: a**b,
}


class NotConstant(Exception):
    pass


def evaluate(node):
    if isinstance(node, ast.Constant):
        return node.value
    if isinstance(node, ast.UnaryOp) and isinstance(node.op, ast.USub):
        return -evaluate(node.operand)
    if isinstance(node, ast.Name) and node.id == "BASE_DIR":
        return "."
    if isinstance(node, ast.BinOp):
        left, right = evaluate(node.left), evaluate(node.right)
        if isinstance(node.op, ast.Div) and isinstance(left, str) and isinstance(right, str):
            return posixpath.normpath(posixpath.join(left, right))
        if type(node.op) in OPERATORS and all(isinstance(v, (int, float)) for v in (left, right)):
            return OPERATORS[type(node.op)](left, right)
    raise NotConstant()


def field_default(value):
    """(alias, default) for a pydantic `Field(...)` call, else (None, the constant)."""
    if isinstance(value, ast.Call) and getattr(value.func, "id", None) == "Field":
        alias = next((kw.value.value for kw in value.keywords if kw.arg in ("validation_alias", "alias")
                      and isinstance(kw.value, ast.Constant)), None)
        default = next((kw.value for kw in value.keywords if kw.arg == "default"), value.args[0] if value.args else None)
        if default is None:
            raise NotConstant()
        return alias, evaluate(default)
    return None, evaluate(value)


def is_getenv(call):
    func = call.func
    if not isinstance(func, ast.Attribute) or len(call.args) < 2:
        return False
    owner = func.value
    if func.attr == "getenv" and getattr(owner, "id", None) == "os":
        return True
    return func.attr == "get" and isinstance(owner, ast.Attribute) and owner.attr == "environ"


def defaults(source):
    found = {}
    tree = ast.parse(source)
    for node in ast.walk(tree):
        if isinstance(node, ast.Call) and is_getenv(node) and isinstance(node.args[0], ast.Constant):
            try:
                found[node.args[0].value] = evaluate(node.args[1])
            except NotConstant:
                pass
        if isinstance(node, ast.ClassDef) and any(
            getattr(base, "id", getattr(base, "attr", "")) == "BaseSettings" for base in node.bases
        ):
            for item in node.body:
                if not (isinstance(item, ast.AnnAssign) and isinstance(item.target, ast.Name) and item.value is not None):
                    continue
                if isinstance(item.value, ast.Call) and is_getenv(item.value):
                    continue  # Already read above.
                try:
                    alias, value = field_default(item.value)
                except NotConstant:
                    continue
                found.setdefault(alias or item.target.id.upper(), value)
    return found


if __name__ == "__main__":
    with open(sys.argv[1], encoding="utf-8") as handle:
        print(json.dumps(defaults(handle.read())))
