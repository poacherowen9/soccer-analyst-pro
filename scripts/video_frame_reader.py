"""Efficiently read sampled video frames without seeking on every frame."""


def read_frame_at(capture, frame_index, next_frame_index, position_property):
    """Read frame_index, decoding forward when possible and seeking only backward.

    capture is an OpenCV-like VideoCapture. next_frame_index is the index that
    the next sequential read would return. Returns (ok, frame, next_index).
    """
    if isinstance(frame_index, bool) or not isinstance(frame_index, int) or frame_index < 0:
        raise ValueError("frame_index must be a non-negative integer")
    if isinstance(next_frame_index, bool) or not isinstance(next_frame_index, int) or next_frame_index < 0:
        raise ValueError("next_frame_index must be a non-negative integer")

    if frame_index < next_frame_index:
        if capture.set(position_property, frame_index) is False:
            raise RuntimeError(f"could not seek to source frame {frame_index}")
        next_frame_index = frame_index

    while next_frame_index < frame_index:
        ok, _ = capture.read()
        if not ok:
            return False, None, next_frame_index
        next_frame_index += 1

    ok, frame = capture.read()
    if not ok:
        return False, None, next_frame_index
    return True, frame, frame_index + 1
