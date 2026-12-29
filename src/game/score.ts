export const SCORE_BUCKET_WIDTH = 5;
export const MIN_PERCENTILE_WINS = 20;

export interface ScoreBucketCount {
  bucket: number;
  count: number;
}

export function scoreForHitCount(hitCount: number) {
  return hitCount <= 0 ? 0 : 2 ** hitCount - 1;
}

export function scoreBucket(score: number) {
  return Math.floor(score / SCORE_BUCKET_WIDTH);
}

export function estimateScorePercentile(score: number, histogram: ScoreBucketCount[]) {
  const bucket = scoreBucket(score);
  let total = 0;
  let below = 0;
  let inBucket = 0;
  for (const bin of histogram) {
    total += bin.count;
    if (bin.bucket < bucket) below += bin.count;
    if (bin.bucket === bucket) inBucket += bin.count;
  }
  if (total >= MIN_PERCENTILE_WINS) {
    return Math.round(100 * (below + inBucket / 2) / total);
  }
}
