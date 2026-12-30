import { promises as fs } from "node:fs";
import path from "node:path";
import * as blazeface from "@tensorflow-models/blazeface";
import "@tensorflow/tfjs-backend-cpu";
import * as tf from "@tensorflow/tfjs-core";
import type { BoundingBox } from "./face-protection-plan.ts";

// BlazeFace (Apache-2.0) is bundled in the repo so face detection runs fully
// server-side and no customer photo ever leaves our infrastructure just to
// locate a face. `outputFileTracingIncludes` in next.config.ts ships the same
// files with the serverless route bundle.
export type FaceModel = Awaited<ReturnType<typeof blazeface.load>>;

export type FacePrediction = {
  box: BoundingBox;
  score: number;
};

const MODEL_RELATIVE_DIRECTORY = path.join(
  "src",
  "lib",
  "virtual-try-on",
  "models",
  "blazeface",
);
const MODEL_SCORE_THRESHOLD = 0.25;
const MODEL_MAX_FACES = 30;

type ModelManifest = {
  modelTopology: unknown;
  format?: string;
  generatedBy?: string;
  convertedBy?: string;
  weightsManifest: Array<{ paths: string[]; weights: unknown[] }>;
};

let modelPromise: Promise<FaceModel> | null = null;

const loadModel = async (): Promise<FaceModel> => {
  await tf.setBackend("cpu");
  await tf.ready();
  const modelDirectory = path.join(process.cwd(), MODEL_RELATIVE_DIRECTORY);
  const manifest = JSON.parse(
    await fs.readFile(path.join(modelDirectory, "model.json"), "utf8"),
  ) as ModelManifest;
  const weightSpecs: unknown[] = [];
  const weightBuffers: Buffer[] = [];
  for (const group of manifest.weightsManifest) {
    weightSpecs.push(...group.weights);
    for (const weightPath of group.paths) {
      weightBuffers.push(
        await fs.readFile(path.join(modelDirectory, weightPath)),
      );
    }
  }
  const weightData = Buffer.concat(weightBuffers);
  const modelUrl = {
    load: async () => ({
      modelTopology: manifest.modelTopology,
      format: manifest.format,
      generatedBy: manifest.generatedBy,
      convertedBy: manifest.convertedBy,
      weightSpecs,
      weightData: weightData.buffer.slice(
        weightData.byteOffset,
        weightData.byteOffset + weightData.byteLength,
      ),
    }),
  };
  return blazeface.load({
    modelUrl: modelUrl as never,
    scoreThreshold: MODEL_SCORE_THRESHOLD,
    maxFaces: MODEL_MAX_FACES,
  });
};

export const getFaceModel = (): Promise<FaceModel> => {
  if (!modelPromise) {
    modelPromise = loadModel().catch((error: unknown) => {
      modelPromise = null;
      throw error;
    });
  }
  return modelPromise;
};

const predictionScore = (probability: unknown): number => {
  if (typeof probability === "number") return probability;
  if (Array.isArray(probability)) return Number(probability[0]);
  if (
    probability &&
    typeof probability === "object" &&
    "dataSync" in probability
  ) {
    const values = (
      probability as { dataSync: () => ArrayLike<number> }
    ).dataSync();
    return Number(values[0] ?? 0);
  }
  return 0;
};

export const predictFaces = async (
  model: FaceModel,
  rgb: Buffer,
  width: number,
  height: number,
): Promise<FacePrediction[]> => {
  const pixels = new Uint8Array(rgb.buffer, rgb.byteOffset, rgb.byteLength);
  const tensor = tf.tensor3d(pixels, [height, width, 3], "int32");
  try {
    const predictions = await model.estimateFaces(tensor, false, false);
    return predictions.map((prediction) => {
      const topLeft = prediction.topLeft as unknown as [number, number];
      const bottomRight = prediction.bottomRight as unknown as [
        number,
        number,
      ];
      return {
        box: {
          x1: Number(topLeft[0]),
          y1: Number(topLeft[1]),
          x2: Number(bottomRight[0]),
          y2: Number(bottomRight[1]),
        },
        score: predictionScore(prediction.probability),
      };
    });
  } finally {
    tensor.dispose();
  }
};
