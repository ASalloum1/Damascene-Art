from pydantic import BaseModel


class GenerateResponse(BaseModel):
    image_base64: str                 # PNG bytes, base64-encoded
    image_mime: str = "image/png"
    input_tokens: int
    output_tokens: int
    model: str


class ThemeMeta(BaseModel):
    id: str
    name_en: str
    name_ar: str


class ThemesResponse(BaseModel):
    themes: list[ThemeMeta]


class ErrorResponse(BaseModel):
    error: str
    detail: str | None = None
