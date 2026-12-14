import sys
import tempfile
import types
import unittest
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
from validate_mot_sequence import inspect_mot_annotations, validate_sequence


class FakeCapture:
    def __init__(self, path, frames=3, fps=25, width=100, height=50, fail_frame=None):
        self.frames = frames
        self.fps = fps
        self.width = width
        self.height = height
        self.fail_frame = fail_frame
        self.position = 0
        self.released = False

    def isOpened(self):
        return True

    def get(self, prop):
        return {
            1: self.fps,
            2: self.frames,
            3: self.width,
            4: self.height,
        }[prop]

    def set(self, prop, value):
        self.position = int(value)
        return True

    def read(self):
        if self.position == self.fail_frame:
            return False, None
        return True, types.SimpleNamespace(shape=(self.height, self.width, 3))

    def release(self):
        self.released = True


def fake_cv2(**kwargs):
    return types.SimpleNamespace(
        VideoCapture=lambda path: FakeCapture(path, **kwargs),
        CAP_PROP_FPS=1,
        CAP_PROP_FRAME_COUNT=2,
        CAP_PROP_FRAME_WIDTH=3,
        CAP_PROP_FRAME_HEIGHT=4,
        CAP_PROP_POS_FRAMES=5,
    )


class MotSequenceValidationTests(unittest.TestCase):
    def make_files(self, root, gt_text=None):
        video = root / "img1.mp4"
        video.write_bytes(b"fake-video")
        seqinfo = root / "seqinfo.ini"
        seqinfo.write_text(
            "[Sequence]\nname=sample\nframeRate=25\nseqLength=3\n"
            "imWidth=100\nimHeight=50\n",
            encoding="utf-8",
        )
        gt = root / "gt.txt"
        gt.write_text(
            gt_text if gt_text is not None else
            "1,7,10,10,10,20,1,-1,-1,-1\n"
            "3,7,12,10,10,20,1,-1,-1,-1\n",
            encoding="utf-8",
        )
        return video, gt, seqinfo

    def test_validates_paired_video_and_ten_column_mot_annotations(self):
        with tempfile.TemporaryDirectory() as directory:
            video, gt, seqinfo = self.make_files(Path(directory))
            with patch.dict(sys.modules, {"cv2": fake_cv2()}):
                result = validate_sequence(video, gt, seqinfo)
        self.assertEqual(result["status"], "structurally_valid")
        self.assertEqual(result["annotations"]["rows"], 2)
        self.assertEqual(result["annotations"]["unique_id_count"], 1)
        self.assertEqual(result["annotations"]["frame_index_base"], 1)
        self.assertEqual(result["annotations"]["column_count"], 10)
        self.assertEqual(result["sequence_length"], 3)

    def test_rejects_video_seqinfo_dimension_or_frame_count_mismatch(self):
        with tempfile.TemporaryDirectory() as directory:
            video, gt, seqinfo = self.make_files(Path(directory))
            with patch.dict(sys.modules, {"cv2": fake_cv2(width=99)}):
                with self.assertRaisesRegex(ValueError, "video/seqinfo mismatch"):
                    validate_sequence(video, gt, seqinfo)

    def test_rejects_undecodable_last_frame(self):
        with tempfile.TemporaryDirectory() as directory:
            video, gt, seqinfo = self.make_files(Path(directory))
            with patch.dict(sys.modules, {"cv2": fake_cv2(fail_frame=2)}):
                with self.assertRaisesRegex(ValueError, "cannot decode frame 2"):
                    validate_sequence(video, gt, seqinfo)

    def test_rejects_duplicate_identity_in_same_frame(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            gt = root / "gt.txt"
            gt.write_text(
                "1,7,10,10,10,20,1,-1,-1,-1\n"
                "1,7,30,10,10,20,1,-1,-1,-1\n",
                encoding="utf-8",
            )
            with self.assertRaisesRegex(ValueError, "duplicate frame/identity"):
                inspect_mot_annotations(gt, 3, 100, 50)

    def test_rejects_ground_truth_frame_outside_sequence(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            gt = root / "gt.txt"
            gt.write_text("4,7,10,10,10,20,1,-1,-1,-1\n", encoding="utf-8")
            with self.assertRaisesRegex(ValueError, "outside"):
                inspect_mot_annotations(gt, 3, 100, 50)

    def test_rejects_inconsistent_mot_column_counts(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            gt = root / "gt.txt"
            gt.write_text(
                "1,7,10,10,10,20,1,-1,-1,-1\n"
                "2,7,10,10,10,20,1,-1,-1\n",
                encoding="utf-8",
            )
            with self.assertRaisesRegex(ValueError, "inconsistent column"):
                inspect_mot_annotations(gt, 3, 100, 50)


if __name__ == "__main__":
    unittest.main()
