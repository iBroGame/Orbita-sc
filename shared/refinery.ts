export interface RefineryMethod {
  id: string;
  tier: "slow" | "normal" | "fast";
  care: "careful" | "normal" | "wasteful";
  yield: number;
  timeFactor: number;
  costFactor: number;
}

export interface RefineryStation {
  id: string;
  system: string;
  name: string;
  yieldMul: number;
  timeMul: number;
  feeMul: number;
}

export interface RefineryOre {
  id: string;
  name: string;
  sellPrice: number;
  minutesPerScu: number;
  yieldBias: number;
  volatile: boolean;
}

export interface RefineryCatalog {
  patch: string;
  note: string;
  feeBase: number;
  methods: RefineryMethod[];
  stations: RefineryStation[];
  ores: RefineryOre[];
}

export interface RefineInput {
  oreId: string;
  scu: number;
  stationId: string;
  methodId: string;
  sellPrice?: number;
}

export interface RefineResult {
  ok: boolean;
  error?: string;
  oreId: string;
  oreName: string;
  methodId: string;
  stationId: string;
  stationName: string;
  inputScu: number;
  yieldFraction: number;
  yieldScu: number;
  sellPrice: number;
  priceSource: "input" | "dataset";
  gross: number;
  fee: number;
  net: number;
  minutes: number;
  profitPerHour: number;
  volatile: boolean;
  station: { yieldMul: number; timeMul: number; feeMul: number };
}

export function refineOre(catalog: RefineryCatalog, input: RefineInput): RefineResult {
  const fail = (error: string): RefineResult => ({
    ok: false,
    error,
    oreId: input.oreId,
    oreName: "",
    methodId: input.methodId,
    stationId: input.stationId,
    stationName: "",
    inputScu: input.scu,
    yieldFraction: 0,
    yieldScu: 0,
    sellPrice: 0,
    priceSource: "dataset",
    gross: 0,
    fee: 0,
    net: 0,
    minutes: 0,
    profitPerHour: 0,
    volatile: false,
    station: { yieldMul: 1, timeMul: 1, feeMul: 1 },
  });

  const ore = catalog.ores.find((item) => item.id === input.oreId);
  const method = catalog.methods.find((item) => item.id === input.methodId);
  const station = catalog.stations.find((item) => item.id === input.stationId);
  if (!ore) return fail("unknown-ore");
  if (!method) return fail("unknown-method");
  if (!station) return fail("unknown-station");
  if (!Number.isFinite(input.scu) || input.scu <= 0 || input.scu > 100000) return fail("bad-scu");

  const priceSource = input.sellPrice != null && input.sellPrice > 0 ? "input" : "dataset";
  const sellPrice = priceSource === "input" ? (input.sellPrice as number) : ore.sellPrice;
  const yieldFraction = method.yield * station.yieldMul * ore.yieldBias;
  const yieldScu = input.scu * yieldFraction;
  const gross = yieldScu * sellPrice;
  const fee = gross * catalog.feeBase * method.costFactor * station.feeMul;
  const net = gross - fee;
  const minutes = input.scu * ore.minutesPerScu * method.timeFactor * station.timeMul;
  const profitPerHour = minutes > 0 ? net / (minutes / 60) : 0;

  return {
    ok: true,
    oreId: ore.id,
    oreName: ore.name,
    methodId: method.id,
    stationId: station.id,
    stationName: station.name,
    inputScu: input.scu,
    yieldFraction: round(yieldFraction, 4),
    yieldScu: round(yieldScu, 2),
    sellPrice,
    priceSource,
    gross: Math.round(gross),
    fee: Math.round(fee),
    net: Math.round(net),
    minutes: round(minutes, 1),
    profitPerHour: Math.round(profitPerHour),
    volatile: ore.volatile,
    station: { yieldMul: station.yieldMul, timeMul: station.timeMul, feeMul: station.feeMul },
  };
}

export function compareMethods(
  catalog: RefineryCatalog,
  input: Omit<RefineInput, "methodId">,
): RefineResult[] {
  return catalog.methods
    .map((method) => refineOre(catalog, { ...input, methodId: method.id }))
    .filter((result) => result.ok);
}

function round(n: number, digits: number): number {
  const p = 10 ** digits;
  return Math.round(n * p) / p;
}
