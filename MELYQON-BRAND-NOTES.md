# MELYQON MUSIC â€” Brand and compatibility notes

- Source base: `https://github.com/Ernani1234/musike` at `41706772a4c1e774e3bf1731ca28711fa1529cf4` (v1.5.1).
- Product display name: **Melyqon Music**.
- Brand palette: graphite `#0B0C0F`, Volt lime `#C3EC52`, white/grey text.
- The playback engine, stream handling, storage schemas, localStorage keys, and package dependency names are intentionally retained.
- Desktop, Android, and iOS app identifiers are preserved (`app.musike.desktop`, `app.musike.android`, `app.musike.ios`) so existing installations can be updated rather than installed as separate apps.
- On desktop first launch, the old `Musike` user-data directory is copied into the new `Melyqon Music` profile only where destination files do not already exist. The old directory is not deleted.
- The original `LICENSE` file is kept unchanged. Review the upstream legal notice and current platform/service terms before distributing or operating this software.

Repository default assumed by the generated README and Docker Compose file: `https://github.com/manish2001hardwin/melyqon-music`. If you name the new repository differently, update those URLs/image names before publishing.
