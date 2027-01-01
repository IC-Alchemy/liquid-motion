import json
import os
import sys
import tempfile
import unittest

import numpy as np

sys.path.insert(0, os.path.join(os.path.dirname(__file__), '..', 'audio'))
import liquid_audio as la  # noqa: E402


class AudioTest(unittest.TestCase):
    def song(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        with open(os.path.join(folder.name, 'score.json'), 'w') as f:
            json.dump({'DURATION': 4, 'T': {'hit': 2}}, f)
        return la.Song(os.path.join(folder.name, 'music.py'))

    def test_a_sound_starts_at_its_time(self):
        song = self.song()
        song.add('fx', np.ones(100), song.T['hit'])
        self.assertEqual(np.flatnonzero(song.tracks['fx'][:, 0])[0], 2 * la.SR)

    def test_sounds_over_the_edges_are_cut(self):
        song = self.song()
        song.add('fx', np.ones(la.SR), -.5)
        song.add('fx', np.ones(la.SR), 99)
        self.assertEqual(np.count_nonzero(song.tracks['fx'][:, 0]), la.SR // 2)

    def test_the_master_meets_its_loudness_and_ceiling(self):
        song = self.song()
        for i in range(8):
            song.kick(i * .5)
            song.add('pad', la.saws([50, 57, 62], .5, 1500), i * .5, .5)
        mix = song.mixdown()
        song.silence(mix, 1.6, 2)
        x = song.master(mix)
        self.assertAlmostEqual(la.loudness(x), -14, delta=.7)
        self.assertLessEqual(np.abs(x).max(), 10 ** (-1.6 / 20) + 1e-6)
        self.assertLess(np.abs(x[int(1.75 * la.SR):int(1.99 * la.SR)]).max(), 1e-3)
        self.assertTrue(os.path.exists(os.path.join(song.folder, 'out', 'music.wav')))

    def test_noise_repeats(self):
        la.seed(7)
        a = la.noise(.1)
        la.seed(7)
        self.assertTrue(np.array_equal(a, la.noise(.1)))

    def test_an_empty_song_is_refused(self):
        song = self.song()
        with self.assertRaises(ValueError):
            song.master(song.mixdown())


if __name__ == '__main__':
    unittest.main()
