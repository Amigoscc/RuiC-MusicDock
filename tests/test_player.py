from pathlib import Path

from fastapi.testclient import TestClient
from desktop.service import read_file_tags
from musicdock.api import create_app


def test_sample_tags():
    path = Path(__file__).resolve().parents[1] / "web" / "tide.mp3"
    tags = read_file_tags(path)
    assert tags["title"] == "潮汐来信"
    assert tags["album"] == "听海手记"
    assert tags["artist_text"] == "MusicDock"
    assert read_file_tags(path.with_suffix(".svg")) == {}


def test_library_legacy_chinese_lyrics(tmp_path):
    audio = tmp_path / "demo.mp3"
    audio.write_bytes(b"ID3")
    line = "[00:01.05]晚风"
    audio.with_suffix(".lrc").write_bytes(line.encode("gb18030"))
    app = create_app()
    with TestClient(app) as client:
        entry = app.state.library.add(
            uid="demo:1", source="netease", source_id="1", title="demo", artists=["test"],
            album="", quality="128k", ext="mp3", path=audio, size=3, duration=60,
            cover_url="", provider="test", lyrics=True,
        )
        result = client.get(f"/api/library/{entry['id']}/lyrics").json()
        assert result["lrc"] == line


def test_player_artwork_uses_cached_track_and_falls_back(monkeypatch):
    from musicdock.models import Track

    calls = []
    jpeg = b"\xff\xd8\xffsample"
    async def image(client, url, timeout):
        calls.append(url)
        return b"" if "900y900" in url else jpeg

    monkeypatch.setattr("musicdock.api.fetch_image", image)
    app = create_app()
    with TestClient(app) as client:
        assert client.get("/api/artwork/unknown").status_code == 404
        assert not calls
        track = Track(source="netease", source_id="479", title="Lost",
                      cover_url="http://p1.music.126.net/cover.jpg?param=240y240")
        app.state.search.remember([track])
        response = client.get("/api/artwork/netease%3A479")
        assert response.status_code == 200
        assert response.content == jpeg
        assert response.headers["content-type"] == "image/jpeg"
        assert calls == ["https://p1.music.126.net/cover.jpg?param=900y900",
                         "https://p1.music.126.net/cover.jpg?param=240y240"]
