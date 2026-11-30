# Known issues

- The bundled recordings are unreviewed. An automatic ASR comparison (docs/audio-voices.md) found the current Mandarin audio, generated through Kokoro's espeak front end, mostly unintelligible to Whisper; it should be regenerated with the recommended voice and misaki front end (#11). Native-speaker review of tone sandhi, polyphonic characters, pacing and naturalness remains necessary before calling the audio pack complete.
- Offline rendering and cached audio fetch are automated in Chromium; audible playback and interruption on actual mobile devices have not been verified.
