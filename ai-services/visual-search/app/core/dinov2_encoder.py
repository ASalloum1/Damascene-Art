"""
DINOv2 image encoder implementation.

Usage:
    encoder = DinoV2Encoder()
    embedding = encoder.encode("path/to/image.jpg")
    # embedding.shape == (1024,)
"""
from threading import Lock

import numpy as np
import torch
from transformers import AutoModel

from app.core.base_encoder import BaseEncoder
from app.core.image_loading import ImageInput, load_rgb_image
from app.core.photo_views import PREPARATION, SIDE, square

# The mean and the spread of the pictures the model was trained on (its preprocessor_config.json).
MEAN = torch.tensor([0.485, 0.456, 0.406]).view(3, 1, 1)
SPREAD = torch.tensor([0.229, 0.224, 0.225]).view(3, 1, 1)


class DinoV2Encoder(BaseEncoder):
    """
    DINOv2 encoder using Hugging Face transformers.

    Loads the model once on initialization and reuses it across all encode calls.
    Outputs are L2-normalized so that inner product equals cosine similarity.
    """

    def __init__(
        self,
        model_name: str = "facebook/dinov2-large",
        device: str = "auto",
    ):
        """
        Initialize the encoder.

        Args:
            model_name: HuggingFace model identifier.
                Default: "facebook/dinov2-large" (1024-dim embeddings).
            device: "cuda", "cpu", or "auto" (uses CUDA if available).
        """
        self._model_name = model_name
        self._device = self._resolve_device(device)
        # Half precision takes half of the card's memory and finds the same. Processors are slow with it.
        self._precision = torch.float16 if self._device == "cuda" else torch.float32

        print(f"[DinoV2Encoder] Loading {model_name} on {self._device}...")
        self._model = AutoModel.from_pretrained(model_name, torch_dtype=self._precision).to(self._device).eval()
        self._embedding_dim = self._model.config.hidden_size  # 1024 for large
        # One picture at a time: the card is shared with the other services, and two at once need twice the memory.
        self._one_at_a_time = Lock()

        # The first picture takes two seconds longer than the next ones. No customer should wait for it.
        self._fingerprint(torch.zeros(3, SIDE, SIDE))
        print("[DinoV2Encoder] Ready.")

    @staticmethod
    def _resolve_device(device: str) -> str:
        """Resolve 'auto' to 'cuda' or 'cpu' based on availability."""
        if device == "auto":
            return "cuda" if torch.cuda.is_available() else "cpu"
        if device == "cuda" and not torch.cuda.is_available():
            raise RuntimeError(
                "CUDA requested but not available. "
                "Use device='cpu' or device='auto'."
            )
        return device

    # --- BaseEncoder interface implementation ---

    @property
    def model_name(self) -> str:
        return self._model_name

    @property
    def preparation(self) -> str:
        return f"{self._model_name}, {PREPARATION}"

    @property
    def embedding_dim(self) -> int:
        return self._embedding_dim

    @property
    def device(self) -> str:
        return self._device

    def encode(self, image: ImageInput) -> np.ndarray:
        """
        Encode a single image to a 1D embedding vector.

        Returns:
            np.ndarray of shape (embedding_dim,), dtype float32, L2-normalized.
        """
        photo = square(load_rgb_image(image))
        colours = torch.from_numpy(np.asarray(photo).copy()).permute(2, 0, 1).float() / 255
        return self._fingerprint((colours - MEAN) / SPREAD)

    def _fingerprint(self, pixels: torch.Tensor) -> np.ndarray:
        with self._one_at_a_time, torch.no_grad():
            seen = self._model(pixel_values=pixels.unsqueeze(0).to(self._device, self._precision))
            # The [CLS] token: one vector that sums up the whole picture.
            vector = seen.pooler_output[0].float()
            return torch.nn.functional.normalize(vector, dim=0).cpu().numpy()
