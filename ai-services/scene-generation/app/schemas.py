from pydantic import BaseModel


class GenerateResponse(BaseModel):
    image_base64: str                 # image bytes, base64-encoded
    image_mime: str                   # the bytes' real type: image/jpeg, image/png or image/webp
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
