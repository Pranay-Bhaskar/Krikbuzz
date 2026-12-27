import mongoose, { Schema, type InferSchemaType } from 'mongoose';
import type {
  Ball,
  ChatMessage,
  ExtraType,
  LeaderboardEntry,
  Match,
  Prediction,
  PredictionBucket,
  User,
  UserRole,
} from './types.js';

const userSchema = new Schema(
  {
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    password_hash: { type: String, required: true },
    name: { type: String, required: true, trim: true },
    role: { type: String, enum: ['fan', 'admin'], default: 'fan', required: true },
  },
  { timestamps: { createdAt: 'created_at', updatedAt: false } }
);

const matchSchema = new Schema(
  {
    id: { type: String, required: true, unique: true },
    title: { type: String, required: true },
    team_a: { type: String, required: true },
    team_b: { type: String, required: true },
    status: { type: String, default: 'live', required: true },
    current_innings: { type: Number, default: 1, required: true },
    overs_limit: { type: Number, default: 20, required: true },
    demo_loop_count: { type: Number, default: 0, required: true },
  },
  { timestamps: { createdAt: 'created_at', updatedAt: false } }
);

const counterSchema = new Schema({
  _id: { type: String, required: true },
  seq: { type: Number, default: 0, required: true },
});

const ballSchema = new Schema(
  {
    match_id: { type: String, required: true, index: true },
    seq: { type: Number, required: true },
    innings: { type: Number, enum: [1, 2], required: true },
    over_num: { type: Number, required: true },
    ball_in_over: { type: Number, required: true },
    legal_ball_num: { type: Number, required: true },
    is_legal: { type: Boolean, default: true, required: true },
    runs_off_bat: { type: Number, default: 0, required: true },
    extras: { type: Number, default: 0, required: true },
    extra_type: { type: String, enum: ['wide', 'noball', 'bye', 'legbye', null], default: null },
    is_wicket: { type: Boolean, default: false, required: true },
    batter: { type: String, required: true },
    striker: { type: String, required: true },
    non_striker: { type: String, required: true },
    bowler: { type: String, required: true },
    commentary: { type: String, default: '' },
  },
  { timestamps: { createdAt: 'created_at', updatedAt: false } }
);
ballSchema.index({ match_id: 1, seq: 1 }, { unique: true });
ballSchema.index({ match_id: 1, innings: 1, over_num: 1 });

const predictionSchema = new Schema(
  {
    match_id: { type: String, required: true },
    user_id: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    innings: { type: Number, enum: [1, 2], required: true },
    over_num: { type: Number, required: true },
    bucket: { type: String, enum: ['0-5', '6-10', '11+'], required: true },
    score: { type: Number, default: null },
    settled: { type: Boolean, default: false, required: true },
  },
  { timestamps: { createdAt: 'created_at', updatedAt: false } }
);
predictionSchema.index({ match_id: 1, user_id: 1, innings: 1, over_num: 1 }, { unique: true });
predictionSchema.index({ match_id: 1, innings: 1, over_num: 1, settled: 1 });

const chatMessageSchema = new Schema(
  {
    match_id: { type: String, required: true, index: true },
    user_id: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    user_name: { type: String, required: true },
    text: { type: String, required: true },
  },
  { timestamps: { createdAt: 'created_at', updatedAt: false } }
);

export const UserModel = mongoose.models.User || mongoose.model('User', userSchema);
export const MatchModel = mongoose.models.Match || mongoose.model('Match', matchSchema);
export const CounterModel = mongoose.models.Counter || mongoose.model('Counter', counterSchema);
export const BallModel = mongoose.models.Ball || mongoose.model('Ball', ballSchema);
export const PredictionModel = mongoose.models.Prediction || mongoose.model('Prediction', predictionSchema);
export const ChatMessageModel = mongoose.models.ChatMessage || mongoose.model('ChatMessage', chatMessageSchema);

type BallDoc = InferSchemaType<typeof ballSchema> & { created_at: Date };

function toIso(d: Date | string | undefined): string {
  if (!d) return new Date().toISOString();
  return d instanceof Date ? d.toISOString() : String(d);
}

function mapBallDoc(doc: BallDoc): Ball {
  return {
    seq: doc.seq,
    innings: doc.innings,
    over_num: doc.over_num,
    ball_in_over: doc.ball_in_over,
    legal_ball_num: doc.legal_ball_num,
    is_legal: Boolean(doc.is_legal),
    runs_off_bat: doc.runs_off_bat,
    extras: doc.extras,
    extra_type: (doc.extra_type ?? null) as ExtraType,
    is_wicket: Boolean(doc.is_wicket),
    batter: doc.batter,
    striker: doc.striker,
    non_striker: doc.non_striker,
    bowler: doc.bowler,
    commentary: doc.commentary ?? '',
    created_at: toIso(doc.created_at),
  };
}

export async function connectDb(uri?: string): Promise<void> {
  const mongoUri = uri || process.env.MONGODB_URI?.trim() || 'mongodb://127.0.0.1:27017/krikbuzz_live';
  await mongoose.connect(mongoUri);
  await Promise.all([
    UserModel.syncIndexes(),
    MatchModel.syncIndexes(),
    BallModel.syncIndexes(),
    PredictionModel.syncIndexes(),
    ChatMessageModel.syncIndexes(),
  ]);
  await seedDemoMatch();
}

export async function disconnectDb(): Promise<void> {
  await mongoose.disconnect();
}

export async function seedDemoMatch(): Promise<void> {
  await MatchModel.updateOne(
    { id: 'demo' },
    {
      $setOnInsert: {
        id: 'demo',
        title: 'India vs Australia — T20 Live',
        team_a: 'India',
        team_b: 'Australia',
        status: 'live',
        current_innings: 1,
        overs_limit: 20,
        demo_loop_count: 0,
      },
    },
    { upsert: true }
  );
}

export async function getAllMatches(): Promise<Match[]> {
  const docs = await MatchModel.find({}).sort({ created_at: 1 }).lean();
  return docs.map((d) => ({
    id: d.id,
    title: d.title,
    team_a: d.team_a,
    team_b: d.team_b,
    status: d.status,
    current_innings: d.current_innings,
    overs_limit: d.overs_limit,
    demo_loop_count: d.demo_loop_count ?? 0,
    created_at: toIso(d.created_at),
  }));
}

export async function getMatchById(matchId: string): Promise<Match | undefined> {
  const d = await MatchModel.findOne({ id: matchId }).lean<{
    id: string;
    title: string;
    team_a: string;
    team_b: string;
    status: string;
    current_innings: number;
    overs_limit: number;
    demo_loop_count?: number;
    created_at: Date;
  } | null>();
  if (!d) return undefined;
  return {
    id: d.id,
    title: d.title,
    team_a: d.team_a,
    team_b: d.team_b,
    status: d.status,
    current_innings: d.current_innings,
    overs_limit: d.overs_limit,
    demo_loop_count: d.demo_loop_count ?? 0,
    created_at: toIso(d.created_at),
  };
}

export async function updateMatchInnings(matchId: string, innings: number, incrementLoop = false): Promise<void> {
  const update: Record<string, unknown> = { $set: { current_innings: innings } };
  if (incrementLoop) {
    update.$inc = { demo_loop_count: 1 };
  }
  await MatchModel.updateOne({ id: matchId }, update);
}

export async function getBallsSince(matchId: string, sinceSeq: number): Promise<Ball[]> {
  const docs = await BallModel.find({ match_id: matchId, seq: { $gt: sinceSeq } })
    .sort({ seq: 1 })
    .lean();
  return docs.map((d) => mapBallDoc(d as unknown as BallDoc));
}

export async function getAllBallsForMatch(matchId: string): Promise<Ball[]> {
  const docs = await BallModel.find({ match_id: matchId }).sort({ seq: 1 }).lean();
  return docs.map((d) => mapBallDoc(d as unknown as BallDoc));
}

export async function insertBall(params: {
  matchId: string;
  innings: number;
  over_num: number;
  ball_in_over: number;
  legal_ball_num: number;
  is_legal: boolean;
  runs_off_bat: number;
  extras: number;
  extra_type: ExtraType;
  is_wicket: boolean;
  striker: string;
  non_striker: string;
  bowler: string;
  commentary: string;
}): Promise<Ball> {
  const counter = await CounterModel.findOneAndUpdate(
    { _id: params.matchId },
    { $inc: { seq: 1 } },
    { upsert: true, new: true }
  );
  const nextSeq = counter.seq;

  const doc = await BallModel.create({
    match_id: params.matchId,
    seq: nextSeq,
    innings: params.innings,
    over_num: params.over_num,
    ball_in_over: params.ball_in_over,
    legal_ball_num: params.legal_ball_num,
    is_legal: params.is_legal,
    runs_off_bat: params.runs_off_bat,
    extras: params.extras,
    extra_type: params.extra_type,
    is_wicket: params.is_wicket,
    batter: params.striker,
    striker: params.striker,
    non_striker: params.non_striker,
    bowler: params.bowler,
    commentary: params.commentary,
  });

  return mapBallDoc(doc.toObject() as unknown as BallDoc);
}

export async function updateBallCommentary(matchId: string, seq: number, commentary: string): Promise<void> {
  await BallModel.updateOne({ match_id: matchId, seq }, { $set: { commentary } });
}

export async function hasOverStarted(matchId: string, innings: number, overNum: number): Promise<boolean> {
  const existing = await BallModel.exists({
    match_id: matchId,
    innings,
    over_num: { $gte: overNum },
  });
  return Boolean(existing);
}

export async function createPrediction(params: {
  matchId: string;
  userId: string;
  innings: number;
  overNum: number;
  bucket: PredictionBucket;
}): Promise<Prediction> {
  const doc = await PredictionModel.create({
    match_id: params.matchId,
    user_id: new mongoose.Types.ObjectId(params.userId),
    innings: params.innings,
    over_num: params.overNum,
    bucket: params.bucket,
    score: null,
    settled: false,
  });

  return {
    id: doc._id.toString(),
    match_id: doc.match_id,
    user_id: doc.user_id.toString(),
    innings: doc.innings,
    over_num: doc.over_num,
    bucket: doc.bucket as PredictionBucket,
    score: doc.score ?? null,
    settled: Boolean(doc.settled),
    created_at: toIso(doc.created_at),
  };
}

function getBucketForRuns(runs: number): PredictionBucket {
  if (runs <= 5) return '0-5';
  if (runs <= 10) return '6-10';
  return '11+';
}

function scoreBucket(predicted: PredictionBucket, actual: PredictionBucket): number {
  if (predicted === actual) return 10;
  const order: PredictionBucket[] = ['0-5', '6-10', '11+'];
  const diff = Math.abs(order.indexOf(predicted) - order.indexOf(actual));
  return diff === 1 ? 3 : 0;
}

export async function scoreOverIfComplete(
  matchId: string,
  innings: number,
  overNum: number
): Promise<boolean> {
  const overBalls = await BallModel.find({
    match_id: matchId,
    innings,
    over_num: overNum,
  }).lean();

  let legalCount = 0;
  let totalRuns = 0;
  for (const b of overBalls) {
    if (b.is_legal) legalCount += 1;
    totalRuns += b.runs_off_bat + b.extras;
  }

  if (legalCount < 6) {
    return false;
  }

  const unsettled = await PredictionModel.find({
    match_id: matchId,
    innings,
    over_num: overNum,
    settled: false,
  });

  if (unsettled.length === 0) {
    return false;
  }

  const actualBucket = getBucketForRuns(totalRuns);
  await Promise.all(
    unsettled.map((pred) => {
      const pts = scoreBucket(pred.bucket as PredictionBucket, actualBucket);
      return PredictionModel.updateOne(
        { _id: pred._id, settled: false },
        { $set: { score: pts, settled: true } }
      );
    })
  );

  return true;
}

export async function getLeaderboard(matchId: string): Promise<LeaderboardEntry[]> {
  const results = await PredictionModel.aggregate([
    { $match: { match_id: matchId, settled: true } },
    {
      $group: {
        _id: '$user_id',
        points: { $sum: { $ifNull: ['$score', 0] } },
        correct_exact: { $sum: { $cond: [{ $eq: ['$score', 10] }, 1, 0] } },
        correct_adjacent: { $sum: { $cond: [{ $eq: ['$score', 3] }, 1, 0] } },
      },
    },
    {
      $lookup: {
        from: 'users',
        localField: '_id',
        foreignField: '_id',
        as: 'user',
      },
    },
    { $unwind: '$user' },
    {
      $project: {
        _id: 0,
        user_id: { $toString: '$_id' },
        name: '$user.name',
        points: 1,
        correct_exact: 1,
        correct_adjacent: 1,
      },
    },
    { $sort: { points: -1, correct_exact: -1, correct_adjacent: -1, name: 1 } },
  ]);

  return results as LeaderboardEntry[];
}

export async function insertChatMessage(
  matchId: string,
  userId: string,
  userName: string,
  text: string
): Promise<ChatMessage> {
  const doc = await ChatMessageModel.create({
    match_id: matchId,
    user_id: new mongoose.Types.ObjectId(userId),
    user_name: userName,
    text,
  });

  return {
    id: doc._id.toString(),
    match_id: doc.match_id,
    user_id: doc.user_id.toString(),
    user_name: doc.user_name,
    text: doc.text,
    created_at: toIso(doc.created_at),
  };
}

export async function findUserByEmail(
  email: string
): Promise<(User & { password_hash: string }) | undefined> {
  const doc = await UserModel.findOne({ email: email.trim().toLowerCase() }).lean<{
    _id: mongoose.Types.ObjectId;
    email: string;
    password_hash: string;
    name: string;
    role: UserRole;
    created_at: Date;
  } | null>();
  if (!doc) return undefined;
  return {
    id: doc._id.toString(),
    email: doc.email,
    password_hash: doc.password_hash,
    name: doc.name,
    role: doc.role as UserRole,
    created_at: toIso(doc.created_at),
  };
}

export async function createUser(
  email: string,
  passwordHash: string,
  name: string,
  role: UserRole = 'fan'
): Promise<User> {
  const doc = await UserModel.create({
    email: email.trim().toLowerCase(),
    password_hash: passwordHash,
    name: name.trim(),
    role,
  });
  return {
    id: doc._id.toString(),
    email: doc.email,
    name: doc.name,
    role: doc.role as UserRole,
    created_at: toIso(doc.created_at),
  };
}

export async function upsertAdminUser(
  email: string,
  passwordHash: string,
  name: string
): Promise<User> {
  const normalizedEmail = email.trim().toLowerCase();
  const doc = await UserModel.findOneAndUpdate(
    { email: normalizedEmail },
    {
      $set: {
        email: normalizedEmail,
        password_hash: passwordHash,
        name: name.trim(),
        role: 'admin',
      },
    },
    { upsert: true, new: true }
  ).lean<{
    _id: mongoose.Types.ObjectId;
    email: string;
    name: string;
    role: UserRole;
    created_at: Date;
  } | null>();

  if (!doc) {
    throw new Error('Failed to upsert admin user');
  }

  return {
    id: doc._id.toString(),
    email: doc.email,
    name: doc.name,
    role: doc.role as UserRole,
    created_at: toIso(doc.created_at),
  };
}
