import { v2 as cloudinary } from "cloudinary";

const stripTrailingCommas = (value: string) => {
  let end = value.length;
  while (end > 0 && value[end - 1] === ",") end -= 1;
  return value.slice(0, end);
};

export const normalizeEnv = (value?: string) => {
  if (value === undefined) return undefined;
  const trimmed = value
    .trim()
    .replace(/^['"]/, "")
    .replace(/['"]$/, "")
    .replace(/^,+/, "");
  return stripTrailingCommas(trimmed).trim();
};

cloudinary.config({
  cloud_name: normalizeEnv(process.env.CLOUDINARY_CLOUD_NAME),
  api_key: normalizeEnv(process.env.CLOUDINARY_API_KEY),
  api_secret: normalizeEnv(process.env.CLOUDINARY_API_SECRET),
});

export default cloudinary;
