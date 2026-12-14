import json
import urllib.error
import urllib.request
from typing import Any

from config import DEFAULT_MODEL, OLLAMA_BASE_URL, OLLAMA_OPTIONS


def _extrair_json_seguro(conteudo: str) -> dict[str, Any]:
    """Extrai um objeto JSON mesmo que o modelo inclua ruído antes ou depois das chaves."""
    texto = conteudo.strip()
    if not texto:
        raise ValueError("Resposta vazia retornada pelo Ollama.")
    try:
        parsed = json.loads(texto)
        if isinstance(parsed, dict):
            return parsed
    except json.JSONDecodeError:
        pass

    inicio = texto.find("{")
    fim = texto.rfind("}")
    if inicio != -1 and fim != -1 and fim > inicio:
        parsed = json.loads(texto[inicio : fim + 1])
        if isinstance(parsed, dict):
            return parsed

    raise ValueError("Não foi possível extrair um objeto JSON válido da resposta do Ollama.")


class OllamaClient:
    def __init__(self, base_url: str = OLLAMA_BASE_URL, model: str = DEFAULT_MODEL) -> None:
        self.base_url = base_url.rstrip("/")
        self.model = model

    def gerar_json(
        self,
        system_prompt: str,
        user_prompt: str,
        keep_alive: str | int = "2m",
        timeout: int = 240,
    ) -> dict[str, Any]:
        payload = {
            "model": self.model,
            "stream": False,
            "format": "json",
            "keep_alive": keep_alive,
            "options": OLLAMA_OPTIONS,
            "messages": [
                {"role": "system", "content": system_prompt},
                {"role": "user", "content": user_prompt},
            ],
        }
        resposta = self._post("/api/chat", payload, timeout=timeout)
        conteudo = resposta.get("message", {}).get("content", "").strip()
        return _extrair_json_seguro(conteudo)

    def descarregar_vram(self) -> None:
        """Força keep_alive=0 para liberar os 4 GB de VRAM ao encerrar a etapa."""
        payload = {
            "model": self.model,
            "messages": [],
            "keep_alive": 0,
        }
        try:
            self._post("/api/chat", payload, timeout=30)
        except Exception as exc:
            print(f"[Aviso] Não foi possível enviar keep_alive=0 ao Ollama: {exc}")

    def _post(self, endpoint: str, payload: dict[str, Any], timeout: int = 120) -> dict[str, Any]:
        url = f"{self.base_url}{endpoint}"
        data = json.dumps(payload).encode("utf-8")
        req = urllib.request.Request(
            url,
            data=data,
            headers={"Content-Type": "application/json"},
            method="POST",
        )
        try:
            with urllib.request.urlopen(req, timeout=timeout) as resp:
                return json.loads(resp.read().decode("utf-8"))
        except urllib.error.URLError as exc:
            raise ConnectionError(
                f"Falha ao conectar no Ollama em {url}. Verifique se o serviço está ativo. Detalhe: {exc}"
            ) from exc