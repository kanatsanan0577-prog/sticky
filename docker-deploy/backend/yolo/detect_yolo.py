"""Run YOLO inference for one image and write a JSON response to stdout."""

from __future__ import annotations

import argparse
import json
from pathlib import Path

import numpy as np
import torch
from PIL import Image
from torchvision.ops import batched_nms
from ultralytics import YOLO


TILE_SIZE = 256


def split_into_tiles(image: Image.Image) -> list[tuple[np.ndarray, int, int]]:
    """Split an image into non-overlapping tiles no larger than 256x256."""
    width, height = image.size
    tiles = []

    for top in range(0, height, TILE_SIZE):
        for left in range(0, width, TILE_SIZE):
            right = min(left + TILE_SIZE, width)
            bottom = min(top + TILE_SIZE, height)
            crop = image.crop((left, top, right, bottom))
            # Ultralytics treats NumPy images as BGR, while PIL crops are RGB.
            tiles.append((np.asarray(crop)[:, :, ::-1].copy(), left, top))

    return tiles


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--weights", type=Path, required=True)
    parser.add_argument("--image", type=Path, required=True)
    parser.add_argument("--confidence", type=float, default=0.2)
    parser.add_argument("--imgsz", type=int, default=640)
    parser.add_argument("--nms-iou", type=float, default=0.3)
    args = parser.parse_args()

    model = YOLO(args.weights)
    detections = []

    with Image.open(args.image) as source_image:
        image = source_image.convert("RGB")
        width, height = image.size
        tiles = split_into_tiles(image)

    for tile, offset_x, offset_y in tiles:
        prediction = model.predict(
            source=tile,
            conf=args.confidence,
            imgsz=args.imgsz,
            max_det=2000,
            verbose=False,
        )[0]

        names = prediction.names
        for box in prediction.boxes:
            class_id = int(box.cls.item())
            x1, y1, x2, y2 = (
                float(value) for value in box.xyxy[0].tolist()
            )
            detections.append({
                "classId": class_id,
                "className": str(names[class_id]),
                "confidence": round(float(box.conf.item()), 4),
                "bbox": {
                    "x1": round(x1 + offset_x, 2),
                    "y1": round(y1 + offset_y, 2),
                    "x2": round(x2 + offset_x, 2),
                    "y2": round(y2 + offset_y, 2),
                },
            })

    if detections:
        boxes = torch.tensor(
            [
                [item["bbox"][key] for key in ("x1", "y1", "x2", "y2")]
                for item in detections
            ],
            dtype=torch.float32,
        )
        scores = torch.tensor(
            [item["confidence"] for item in detections], dtype=torch.float32
        )
        classes = torch.tensor(
            [item["classId"] for item in detections], dtype=torch.int64
        )
        keep = batched_nms(boxes, scores, classes, args.nms_iou).tolist()
        detections = [detections[index] for index in keep]

    print(
        json.dumps(
            {"width": width, "height": height, "total": len(detections), "detections": detections},
            ensure_ascii=False,
        )
    )


if __name__ == "__main__":
    main()
