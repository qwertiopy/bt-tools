"""Decode BlockTanks .btnks replays (versions 1.0.2 and 1.0.3) to JSON."""
import argparse
import json
import sys
import zlib
from pathlib import Path


def decode_frame(record, index):
    data = bytes(record["data"])
    if len(data) < 5 or len(data) < 5 + 8 * data[3]:
        raise ValueError("truncated snapshot")
    end = 4 + 8 * data[3]
    tanks = []
    for offset in range(4, end, 8):
        flags, xh, yh, xl, yl, vx, vy, angle = data[offset:offset + 8]
        tanks.append(dict(id=flags >> 2, state=flags & 3, x=xh * 256 + xl,
                          y=yh * 256 + yl, vxRaw=vx - 128, vyRaw=vy - 128,
                          angleRaw=angle))
    # Only zero has been validated at this boundary. Keep other layouts opaque.
    if data[end]:
        raise ValueError("unrecognised snapshot extension")
    offset = end + 1
    paths = []
    while offset < len(data):
        start = offset
        if len(data) - offset < 3:
            raise ValueError("truncated path header")
        actor, flags, count = data[offset:offset + 3]
        offset += 3
        if count < 2 or len(data) - offset < count * 5:
            raise ValueError("invalid path length")
        points = []
        for _ in range(count):
            xh, yh, xl, yl, time = data[offset:offset + 5]
            points.append(dict(x=xh * 256 + xl, y=yh * 256 + yl, timeRaw=time))
            offset += 5
        paths.append(dict(byteOffset=start, actorId=actor, typeCode=flags >> 4,
                          teamCode=flags & 15, points=points))
    frame = dict(index=index, timeMs=record["timeOffset"],
                 clockRaw=int.from_bytes(data[:3], "big"), tanks=tanks, paths=paths)
    # Optional BT Tools data for sub-unit positions and Arena presentation.
    extra = record.get("btArena")
    if extra:
        frame["cameraId"] = extra["cameraId"]
        for tank, (x, y, angle, shield) in zip(tanks, extra["tanks"], strict=True):
            tank.update(x=x, y=y, angleRaw=angle, shield=shield)
        for path, (duration, points) in zip(paths, extra["paths"], strict=True):
            if duration is not None:
                path["arenaDuration"] = duration
            for point, (x, y, time) in zip(path["points"], points, strict=True):
                point.update(x=x, y=y, timeRaw=time)
    return frame


def decode(path):
    document = json.loads(zlib.decompress(Path(path).read_bytes()))
    if not isinstance(document, dict):
        raise ValueError("expected a replay object")
    if document.get("replayVersion") not in ("1.0.2", "1.0.3"):
        raise ValueError(f"unsupported replay version {document.get('replayVersion')!r}")
    result = {key: value for key, value in document.items() if key != "binaryBuffer"}
    result["frames"] = []
    result["unknownFrames"] = []
    for i, record in enumerate(document["binaryBuffer"]):
        try:
            result["frames"].append(decode_frame(record, i))
        except (ValueError, TypeError, KeyError) as exc:
            result["unknownFrames"].append(dict(index=i, reason=str(exc), record=record))
    return result


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("replay", type=Path, help="compressed .btnks replay")
    parser.add_argument("-o", "--output", type=Path)
    args = parser.parse_args()
    try:
        result = decode(args.replay)
        if args.output:
            if args.output.resolve() == args.replay.resolve():
                parser.error("output would overwrite input replay")
            args.output.write_text(json.dumps(result, separators=(",", ":")), encoding="utf8")
        else:
            json.dump(result, sys.stdout, separators=(",", ":"))
    except (OSError, ValueError, TypeError, KeyError, zlib.error) as exc:
        parser.exit(1, f"Decode failed: {exc}\n")


if __name__ == "__main__":
    main()
