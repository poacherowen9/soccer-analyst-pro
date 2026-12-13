import json
import tempfile
import unittest
from pathlib import Path

import sys
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
from prepare_soccertrack_benchmark import convert


class SoccerTrackGroundTruthTests(unittest.TestCase):
    def test_converts_mot_boxes_to_relative_sampled_reference(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            info = root / "seqinfo.ini"
            info.write_text(
                "[Sequence]\nname=sample\nframeRate=25\nseqLength=75\nimWidth=1000\nimHeight=500\n",
                encoding="utf-8",
            )
            gt = root / "gt.txt"
            gt.write_text(
                "1,7,100,50,200,100,1,1,1\n"
                "26,7,200,100,100,100,1,1,1\n"
                "26,99,1,1,5,5,1,-1,1\n"
                "51,8,900,450,200,100,1,1,1\n"
                "52,9,10,10,10,10,1,1,1\n",
                encoding="utf-8",
            )
            result = convert(gt, info, start_frame=1, end_frame=51, stride=25,\n                             source_name="SoccerTrack v2 MOTChallenge annotations",\n                             license_name="CC BY 4.0")
            self.assertEqual([frame["sourceFrame"] for frame in result["frames"]], [0, 25, 50])
            self.assertEqual(result["frameIndexBase"], 1)
            self.assertEqual([frame["timestampSeconds"] for frame in result["frames"]], [0, 1, 2])
            self.assertEqual(result["frames"][0]["objects"][0]["id"], "7")
            self.assertEqual(result["frames"][0]["objects"][0]["boxPercent"],
                             {"xmin": 10, "ymin": 10, "xmax": 30, "ymax": 30})
            self.assertEqual(len(result["frames"][1]["objects"]), 1)
            self.assertEqual(result["frames"][2]["objects"][0]["boxPercent"],
                             {"xmin": 90, "ymin": 90, "xmax": 100, "ymax": 100})
            self.assertEqual(result["license"], "CC BY 4.0")


    def test_converts_soccertrack_zero_based_rows_with_placeholder_columns(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            info = root / "seqinfo.ini"
            info.write_text(
                "[Sequence]\nframeRate=25\nseqLength=50\nimWidth=3840\nimHeight=1906\n",
                encoding="utf-8",
            )
            gt = root / "117092.txt"
            gt.write_text(
                "0,1,964.05,746.08,21.52,34.87,-1,-1,-1,-1\n"
                "25,1,1000,700,30,40,-1,-1,-1,-1\n"
                "26,2,100,100,20,30,-1,-1,-1,-1\n",
                encoding="utf-8",
            )
            result = convert(gt, info, start_frame=0, end_frame=25, stride=25)
            self.assertEqual([frame["sourceFrame"] for frame in result["frames"]], [0, 25])
            self.assertEqual([frame["timestampSeconds"] for frame in result["frames"]], [0, 1])
            self.assertEqual([len(frame["objects"]) for frame in result["frames"]], [1, 1])
            self.assertEqual(result["frames"][0]["objects"][0]["id"], "1")

    def test_preserves_explicit_source_and_license_metadata(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            info = root / "seqinfo.ini"
            info.write_text(
                "[Sequence]\nframeRate=25\nseqLength=5\nimWidth=100\nimHeight=50\n",
                encoding="utf-8",
            )
            gt = root / "gt.txt"
            gt.write_text("1,7,10,10,10,20,1,1,1\n", encoding="utf-8")
            result = convert(
                gt, info, start_frame=1, end_frame=1, stride=1,
                source_name="Independent MOT dataset",
                license_name="Dataset license not verified",
            )
            self.assertEqual(result["source"], "Independent MOT dataset")
            self.assertEqual(result["license"], "Dataset license not verified")

    def test_generic_conversion_does_not_assume_dataset_license(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            info = root / "seqinfo.ini"
            info.write_text(
                "[Sequence]\nframeRate=25\nseqLength=5\nimWidth=100\nimHeight=50\n",
                encoding="utf-8",
            )
            gt = root / "gt.txt"
            gt.write_text("1,7,10,10,10,20,1,1,1\n", encoding="utf-8")
            result = convert(gt, info, start_frame=1, end_frame=1, stride=1)
            self.assertEqual(result["source"], "MOTChallenge annotations")
            self.assertEqual(result["license"], "Unspecified")

    def test_class_filter_can_be_overridden_for_other_mot_exports(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            info = root / "seqinfo.ini"
            info.write_text(
                "[Sequence]\nframeRate=25\nseqLength=5\nimWidth=100\nimHeight=50\n",
                encoding="utf-8",
            )
            gt = root / "gt.txt"
            gt.write_text(
                "1,7,10,10,10,20,1,1,1\n"
                "1,8,30,10,10,20,1,2,1\n",
                encoding="utf-8",
            )
            players = convert(gt, info, start_frame=1, end_frame=1, stride=1)
            alternate = convert(
                gt, info, start_frame=1, end_frame=1, stride=1, class_id=2
            )
            all_classes = convert(
                gt, info, start_frame=1, end_frame=1, stride=1, class_id=None
            )
            self.assertEqual([x["id"] for x in players["frames"][0]["objects"]], ["7"])
            self.assertEqual([x["id"] for x in alternate["frames"][0]["objects"]], ["8"])
            self.assertEqual(len(all_classes["frames"][0]["objects"]), 2)

    def test_rejects_invalid_bounds_and_bad_rows(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            info = root / "seqinfo.ini"
            info.write_text(
                "[Sequence]\nframeRate=25\nseqLength=10\nimWidth=100\nimHeight=50\n",
                encoding="utf-8",
            )
            gt = root / "gt.txt"
            gt.write_text("1,1,1,1,10,10,1,1,1\n", encoding="utf-8")
            with self.assertRaisesRegex(ValueError, "start-frame"):
                convert(gt, info, start_frame=-1)
            gt.write_text("not,a,valid,row\n", encoding="utf-8")
            with self.assertRaisesRegex(ValueError, "fewer than 9"):
                convert(gt, info)


    def test_explicit_zero_based_sequence_with_missing_frame_zero(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            info = root / "seqinfo.ini"
            info.write_text(
                "[Sequence]\nframeRate=25\nseqLength=20\nimWidth=100\nimHeight=50\n",
                encoding="utf-8",
            )
            gt = root / "gt.txt"
            gt.write_text("5,1,10,10,10,10,1,1,1\n", encoding="utf-8")
            result = convert(gt, info, start_frame=5, end_frame=5, stride=1,
                             frame_index_base=0)
            self.assertEqual(result["frames"][0]["sourceFrame"], 5)
            self.assertEqual(result["frameIndexBase"], 0)


    def test_preserves_zero_confidence_mot_ignore_boxes(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            info = root / "seqinfo.ini"
            info.write_text(
                "[Sequence]\nframeRate=25\nseqLength=5\nimWidth=100\nimHeight=50\n",
                encoding="utf-8",
            )
            gt = root / "gt.txt"
            gt.write_text(
                "1,7,10,10,10,20,1,1,1\n"
                "1,99,30,10,10,20,0,1,0.2\n",
                encoding="utf-8",
            )
            result = convert(gt, info, start_frame=1, end_frame=1, stride=1)
            objects = result["frames"][0]["objects"]
            self.assertEqual(len(objects), 2)
            self.assertFalse(objects[0]["ignore"])
            self.assertTrue(objects[1]["ignore"])


if __name__ == "__main__":
    unittest.main()
