import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
from video_frame_reader import read_frame_at


class FakeCapture:
    def __init__(self, frames):
        self.frames = list(frames)
        self.position = 0
        self.seeks = []

    def set(self, prop, value):
        self.seeks.append((prop, value))
        self.position = int(value)
        return True

    def read(self):
        if self.position >= len(self.frames):
            return False, None
        value = self.frames[self.position]
        self.position += 1
        return True, value


class SequentialFrameReaderTests(unittest.TestCase):
    def test_decodes_forward_without_repeated_seeks(self):
        cap = FakeCapture(range(10))
        ok0, frame0, next_index = read_frame_at(cap, 0, 0, 1)
        ok5, frame5, next_index = read_frame_at(cap, 5, next_index, 1)
        self.assertTrue(ok0 and ok5)
        self.assertEqual((frame0, frame5), (0, 5))
        self.assertEqual(cap.seeks, [])
        self.assertEqual(next_index, 6)

    def test_seeks_only_when_requested_frame_moves_backward(self):
        cap = FakeCapture(range(10))
        ok, frame, next_index = read_frame_at(cap, 5, 0, 1)
        self.assertTrue(ok)
        ok, frame, next_index = read_frame_at(cap, 2, next_index, 1)
        self.assertTrue(ok)
        self.assertEqual(frame, 2)
        self.assertEqual(cap.seeks, [(1, 2)])
        self.assertEqual(next_index, 3)

    def test_reports_end_of_video_when_skip_or_read_runs_out(self):
        cap = FakeCapture([0, 1])
        ok, frame, next_index = read_frame_at(cap, 5, 0, 1)
        self.assertFalse(ok)
        self.assertIsNone(frame)
        self.assertEqual(next_index, 2)

    def test_rejects_invalid_frame_indexes(self):
        with self.assertRaises(ValueError):
            read_frame_at(FakeCapture([]), -1, 0, 1)
        with self.assertRaises(ValueError):
            read_frame_at(FakeCapture([]), 0, -1, 1)


if __name__ == "__main__":
    unittest.main()
