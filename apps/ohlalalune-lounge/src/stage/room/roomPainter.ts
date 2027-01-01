import type { Scene } from "@ohlalalune/contracts";

import { Brush, createLayer, type Paint } from "@/stage/drawing/brush";
import { css, mix, WHITE } from "@/stage/drawing/color";
import { clamp, smooth } from "@/stage/drawing/numbers";
import { createRandom } from "@/stage/drawing/random";
import { Band } from "@/stage/performers/band";
import { Singer } from "@/stage/performers/singer";
import { findScenery, lineUpOf } from "@/stage/sceneries";
import { isOutdoor, type SceneryKey } from "@/stage/sceneries/names";
import { isDressedAlike } from "@/stage/stageLook";
import type { Canvas, Scenery } from "@/stage/sceneries/scenery";
import { paintSign } from "@/stage/sceneries/sign";
import type { SeasonKey } from "@/stage/seasons";
import { findTheme } from "@/stage/themes";
import type { ThemeKey } from "@/stage/themes/names";
import type { StageTheme, StillLayer } from "@/stage/themes/theme";

import { Audience } from "./audience";
import { BlendedVideo } from "./blendedVideo";
import { Decorations } from "./decorations";
import { entranceDoor, FrontDoor, paintExit } from "./doorway";
import { Flowers } from "./flowers";
import type { Frame } from "./frame";
import { drawHouseMoon } from "./houseMoon";
import { isBelow, type Layout, layOut, type Rectangle, type StagePlaces } from "./layout";
import type { Mood } from "./mood";
import { heightAbove } from "./movingPlaces";
import { drawGlass, drawOwnTable, glassAt, type OwnTable } from "./ownTable";
import { drawHouseLight, drawLip, SINGER_IN_FRONT } from "./stageFloor";
import type { Tablemates } from "./tablemates";
import { AT_THE_TABLE, type Eyes, strideAt, type WayOut } from "./walk";
import { drawWeather } from "./weather";

const MAXIMUM_PIXEL_RATIO = 2;
/** A size that has not changed for this long will stay. */
const REST_MILLISECONDS = 140;
const REFLECTION_STRIP = 3;
/** The light in the air around the singer. What falls on them is drawn with them. */
const SINGER_BEAM = 0.22;
const SINGER_GLOW = 0.08;
const ENTRANCE_ZOOM = 3.2;
/** Where a singer waits out of sight, from their place on stage, in halves of the stage. */
const WINGS = 1.05;
/** Some of the dark edge stays in daylight, so that the eye still goes to the stage. */
const SHADE_AT_NOON = 0.35;
/** The musicians stand a little behind the middle of the stage, as a share of the height. */
const BAND_BEHIND = 0.012;
const BAND_SIZE = 0.97;
/** The guests in front are out of focus too, and drawn with fewer pixels. */
const AUDIENCE_PIXELS = 0.6;

export interface Place {
  sceneryKey: SceneryKey;
  scene: Scene;
  /** What the lounge is decorated for at the moment. */
  seasonKey: SeasonKey | null;
  themeKey: ThemeKey;
}

interface RoomPicture {
  mood: Mood;
  places: StagePlaces;
  seconds: number;
  deltaSeconds: number;
  isStill: boolean;
  ownTable: OwnTable;
  tablemates: Tablemates;
  /** Darkness over the whole room, from 0 to 1. The player is never covered. */
  veil: number;
  blendedVideo: HTMLVideoElement | null;
  eyes: Eyes;
}

/** Draws one place. It knows nothing about shows, sockets or React. */
export class RoomPainter {
  readonly flowers = new Flowers();
  layout: Layout = layOut(1, 1);

  private readonly paint: Paint;
  private readonly brush: Brush;
  private readonly audience = new Audience();
  private readonly band = new Band();
  private readonly singer = new Singer();
  private readonly blendedVideo = new BlendedVideo();
  private readonly decorations = new Decorations();
  private readonly isMotionReduced = matchMedia("(prefers-reduced-motion: reduce)");
  private place: Place | null = null;
  private pixelRatio = 1;
  private restTimer: ReturnType<typeof setTimeout> | undefined;
  private layers: {
    backdrop: HTMLCanvasElement;
    foreground: HTMLCanvasElement | null;
    /** Missing under the sky, which has its own, and on a wall that shines. */
    moon: HTMLCanvasElement | null;
    entrance: HTMLCanvasElement;
    vignette: HTMLCanvasElement;
  } | null = null;
  /** Painted when a guest gets up. Most of them stay for hours. */
  private exitDoor: HTMLCanvasElement | null = null;
  private frontDoor: FrontDoor | null = null;
  private guests: { brush: Brush } | null = null;

  constructor(private readonly canvas: HTMLCanvasElement) {
    const paint = canvas.getContext("2d", { alpha: false });
    if (!paint) throw new Error("this browser cannot draw");
    this.paint = paint;
    this.brush = new Brush(paint);
  }

  get prefersStillness(): boolean {
    return this.isMotionReduced.matches;
  }

  resize(width: number, height: number, mayHaveTwoRows = false): void {
    // A page that is being left is hidden first. Nobody sees a stage without a size, and nothing on it can be measured.
    if (!width || !height) return;
    this.pixelRatio = Math.min(devicePixelRatio || 1, MAXIMUM_PIXEL_RATIO);
    this.layout = layOut(width, height, mayHaveTwoRows);
    if (!this.layers || !this.place) {
      this.paintLayers();
      return;
    }
    // While a panel slides in the size changes with every frame. The old layers are stretched until it rests.
    this.audience.seat(this.layout, this.place.scene.crowdSeed, findScenery(this.place.sceneryKey).seating);
    clearTimeout(this.restTimer);
    this.restTimer = setTimeout(() => this.paintLayers(), REST_MILLISECONDS);
  }

  dispose(): void {
    clearTimeout(this.restTimer);
  }

  /** Returns true when the guest arrives somewhere else, or finds the stage set anew. */
  moveTo(place: Place): boolean {
    const isElsewhere =
      this.place?.sceneryKey !== place.sceneryKey ||
      this.place.themeKey !== place.themeKey ||
      !isDressedAlike(this.place.scene, place.scene);
    if (!isElsewhere && this.place?.seasonKey === place.seasonKey) return false;
    this.place = place;
    this.paintLayers();
    return isElsewhere;
  }

  drawRoom(picture: RoomPicture): void {
    if (!this.place || !this.layers) return;
    const scenery = findScenery(this.place.sceneryKey);
    const theme = findTheme(this.place.themeKey);
    const frame = this.frame(picture, this.place.scene, theme);
    const { brush, paint } = this;
    const { centerX, halfStage, height, stageY, usable, width } = this.layout;
    const { places } = picture;
    const { mood } = frame;

    this.reset(picture.eyes);
    paint.fillStyle = scenery.ground;
    paint.fillRect(0, 0, width, height);
    paint.globalAlpha = clamp(scenery.backdropGlow + mood.house * 0.34 + mood.stage * 0.4, 0, 1);
    paint.drawImage(this.layers.backdrop, 0, 0, width, stageY + 4);
    paint.globalAlpha = 1;
    scenery.drawProps?.(frame);
    if (this.layers.moon) drawHouseMoon(frame, this.layers.moon);
    theme.drawFloor(frame, { colors: scenery.floor, daylight: scenery.daylight });
    const lamplight = 1 - (scenery.daylight ?? 0);
    theme.drawLamps(frame, lamplight, scenery.air);
    this.decorations.drawProps(frame, clamp(0.35 + mood.house * 0.4 + mood.stage * 0.5, 0, 1));
    const lineUp = lineUpOf(this.place.sceneryKey, this.place.scene);
    const bandFrame = { ...frame, layout: { ...this.layout, stageY: stageY - usable * BAND_BEHIND } };
    const drawBandHere = () =>
      places.band && this.band.draw(bandFrame, places.band.size * BAND_SIZE, lineUp, picture.deltaSeconds);
    // What a small screen stands on is behind the people who play below it.
    const isBandInFront = places.band !== null && places.screen !== null && isBelow(places.band, places.screen, stageY);
    if (!isBandInFront) drawBandHere();
    const drawScreenHere = () => {
      if (mood.screen > 0 && places.screen) this.drawScreen(frame, scenery, places.screen, picture.blendedVideo);
    };
    // In a low window the player reaches below the stage, and the guests would hide the edge of its frame.
    const isScreenInFront = places.screen !== null && places.screen.y + places.screen.height > stageY;
    if (!isScreenInFront) drawScreenHere();
    if (isBandInFront) drawBandHere();
    if (places.singer && mood.singer > 0.01) {
      const { size, x } = places.singer;
      const walked = x + (frame.isMotionReduced ? 0 : 1 - smooth(mood.walk)) * halfStage * WINGS;
      this.singer.draw(frame, walked - size * 0.05, stageY + usable * SINGER_IN_FRONT, size, picture.deltaSeconds);
      brush.addLight(() => {
        brush.beam(
          centerX - halfStage * 0.3,
          0,
          walked,
          stageY + usable * SINGER_IN_FRONT,
          size * 0.5,
          mix(mood.light, WHITE, 0.55),
          SINGER_BEAM * mood.spot * theme.haze,
        );
        brush.glow(
          walked,
          stageY - size * 0.62,
          size * 0.5,
          size * 0.6,
          mix(mood.light, WHITE, 0.3),
          SINGER_GLOW * mood.spot * mood.singer,
        );
      });
    }
    this.flowers.draw(frame);
    drawWeather(frame);
    const isDry = this.place.scene.weather.kind !== "rain";
    if (isDry && isOutdoor(this.place.sceneryKey)) this.decorations.drawAir(frame);
    const hangingLight = clamp(0.18 + scenery.backdropGlow + mood.house * 0.5 + mood.stage * 0.5, 0, 1);
    if (this.layers.foreground) {
      paint.globalAlpha = hangingLight;
      paint.drawImage(this.layers.foreground, 0, 0, width, stageY);
      paint.globalAlpha = 1;
    }
    this.decorations.drawGarland(frame, hangingLight);
    drawLip(frame, scenery.ground);
    drawHouseLight(frame, scenery.houseLight);
    const { tablemates } = picture;
    tablemates.advance(picture.deltaSeconds, frame.isMotionReduced);
    this.drawAudience(frame, tablemates);
    tablemates.draw(frame);
    drawOwnTable(frame, scenery.ground);
    const glass = glassAt(this.layout, picture.ownTable, tablemates.ownMouth(this.layout), frame.seconds);
    tablemates.drawReach(frame, glass);
    drawGlass(frame, picture.ownTable, glass);
    if (isScreenInFront) drawScreenHere();
    paint.globalAlpha = clamp(lamplight + SHADE_AT_NOON, 0, 1);
    paint.drawImage(this.layers.vignette, 0, 0, width, height);
    paint.globalAlpha = 1;
    this.drawVeil(picture.veil);
  }

  private drawAudience(frame: Frame, tablemates: Tablemates): void {
    const { height, lipY, width } = this.layout;
    const tall = height - lipY;
    const ratio = this.pixelRatio * AUDIENCE_PIXELS;
    const [pixelsWide, pixelsTall] = [Math.round(width * ratio), Math.round(tall * ratio)];
    let guests = this.guests;
    if (guests?.brush.paint.canvas.width !== pixelsWide || guests.brush.paint.canvas.height !== pixelsTall) {
      guests = { brush: new Brush(createLayer(width, tall, ratio).paint) };
      this.guests = guests;
    }
    const { paint } = guests.brush;
    paint.setTransform(ratio, 0, 0, ratio, 0, -lipY * ratio);
    paint.clearRect(0, lipY, width, tall);
    this.audience.draw({ ...frame, brush: guests.brush }, tablemates.rowsAhead, tablemates.clearing(this.layout));
    paint.globalCompositeOperation = "source-atop";
    const { color, strength } = frame.theme.audienceShade;
    paint.fillStyle = css(color, strength * frame.mood.stage);
    paint.fillRect(0, lipY, width, tall);
    paint.globalCompositeOperation = "source-over";
    this.paint.drawImage(paint.canvas, 0, lipY, width, tall);
  }

  /** What a guest sees who turns away from the stage and leaves. */
  drawWayOut({ door, hasTurned, veil }: WayOut): void {
    if (!this.place || !this.layers) return;
    const { height, width } = this.layout;
    const scenery = findScenery(this.place.sceneryKey);
    if (!this.exitDoor) {
      const canvas = this.paintLayer(height, (layer) => paintExit(layer, scenery, this.pixelRatio));
      findTheme(this.place.themeKey).finishFront(this.still(canvas));
      this.exitDoor = canvas;
    }
    this.reset(door, !hasTurned);
    this.paint.drawImage(this.exitDoor, 0, 0, width, height);
    this.reset(AT_THE_TABLE, true);
    this.drawVeil(veil);
  }

  /** `progress` goes from standing outside (0) to walking in (1). */
  drawEntrance(seconds: number, progress: number, veil: number): void {
    if (!this.place || !this.layers) return;
    const { height, width } = this.layout;
    const scenery = findScenery(this.place.sceneryKey);
    const { entrance, ground: dark } = scenery;
    const { paint } = this;
    const ground = height * entrance.ground;
    const isStill = this.isMotionReduced.matches;
    const walked = smooth(progress);
    const zoom = isStill ? 1 : 1 + walked * walked * (ENTRANCE_ZOOM - 1);
    const focusY = ground * 0.8;
    const stride = isStill || progress === 0 || progress === 1 ? 0 : strideAt(progress) * height;

    this.reset();
    paint.fillStyle = dark;
    paint.fillRect(0, 0, width, height);
    paint.save();
    paint.translate(width / 2, focusY + (height / 2 - focusY) * walked + stride);
    paint.scale(zoom, zoom);
    paint.translate(-width / 2, -focusY);
    paint.drawImage(this.layers.entrance, 0, 0, width, ground);
    this.frontDoor?.drawOpening(paint, progress);
    entrance.drawLife?.({
      brush: this.brush,
      layout: this.layout,
      door: entranceDoor(scenery, this.layout),
      drift: isStill ? 0 : seconds,
    });
    this.decorations.drawDoorLights(this.brush, isStill ? 0 : seconds);
    this.drawReflection(this.layers.entrance, ground, isStill ? 0 : seconds);
    paint.restore();
    this.drawVeil(veil);
  }

  private frame({ isStill, mood, places, seconds }: RoomPicture, scene: Scene, theme: StageTheme): Frame {
    const isMotionReduced = this.isMotionReduced.matches;
    return {
      brush: this.brush,
      layout: this.layout,
      places,
      scene,
      theme,
      mood: { ...mood, light: theme.toneOf(mood.light), secondLight: theme.toneOf(mood.secondLight) },
      seconds,
      drift: isMotionReduced ? 0 : seconds,
      isMotionReduced,
      isStill,
    };
  }

  private drawScreen(frame: Frame, scenery: Scenery, screen: Rectangle, video: HTMLVideoElement | null): void {
    if (video) {
      this.blendedVideo.draw(frame, video, screen);
      return;
    }
    this.paint.save();
    this.paint.translate(0, -heightAbove(screen, frame.mood.screen));
    scenery.drawScreenFrame(frame, screen);
    this.paint.fillStyle = "#050305";
    this.paint.fillRect(screen.x, screen.y, screen.width, screen.height);
    this.paint.restore();
  }

  private drawVeil(veil: number): void {
    if (veil <= 0.002) return;
    this.paint.fillStyle = `rgba(7,2,4,${clamp(veil, 0, 1).toFixed(3)})`;
    this.paint.fillRect(0, 0, this.layout.width, this.layout.height);
  }

  /** The wet ground mirrors the entrance in strips that shift slowly. */
  private drawReflection(source: HTMLCanvasElement, ground: number, seconds: number): void {
    const { height, width } = this.layout;
    const { paint } = this;
    const strips = Math.ceil((height - ground) / REFLECTION_STRIP);
    const strip = (height - ground) / strips;
    const scale = source.height / ground;
    for (let index = 0; index < strips; index += 1) {
      const sourceY = ground - (index + 1) * strip * 1.25;
      if (sourceY < 0) break;
      const offset = seconds ? Math.sin(seconds * 1.7 + index * 0.32) * (0.6 + (index / strips) * 7) : 0;
      paint.globalAlpha = 0.5 * (1 - index / strips);
      paint.drawImage(
        source,
        0,
        sourceY * scale,
        source.width,
        strip * 1.25 * scale,
        offset,
        ground + index * strip,
        width,
        strip + 1,
      );
    }
    paint.globalAlpha = 1;
    paint.fillStyle = "#050a0b";
    paint.fillRect(0, ground - 1, width, 4);
  }

  /** A canvas is emptied when its size changes, so that happens right before it is drawn again. */
  private reset({ x, y, zoom }: Eyes = AT_THE_TABLE, isSamePicture = false): void {
    const [width, height] = [this.layout.width, this.layout.height].map((length) => Math.round(length * this.pixelRatio));
    if (!isSamePicture && this.canvas.width !== width && width) this.canvas.width = width;
    if (!isSamePicture && this.canvas.height !== height && height) this.canvas.height = height;
    const ratio = this.pixelRatio;
    this.paint.setTransform(ratio * zoom, 0, 0, ratio * zoom, ratio * x, ratio * y);
    this.paint.globalAlpha = 1;
    this.paint.globalCompositeOperation = "source-over";
  }

  private paintLayers(): void {
    if (!this.place || this.layout.width <= 1) return;
    const { height, stageY } = this.layout;
    const { scene, sceneryKey, seasonKey, themeKey } = this.place;
    const theme = findTheme(themeKey);
    const scenery = findScenery(sceneryKey);
    const paintLayer = (layerHeight: number, draw: (canvas: Canvas) => void) => this.paintLayer(layerHeight, draw);
    this.exitDoor = null;
    const finishFront = (canvas: HTMLCanvasElement) => theme.finishFront(this.still(canvas));
    const frontDoor = new FrontDoor(scenery, finishFront);
    this.frontDoor = frontDoor;
    const { paintForeground } = scenery;
    const isUnderTheSky = isOutdoor(sceneryKey);
    const hasMoon = theme.moon.isEverywhere || !(isUnderTheSky || scenery.hasShiningWall);
    const finished = (canvas: HTMLCanvasElement, finish: (layer: StillLayer) => void) => {
      finish(this.still(canvas));
      return canvas;
    };
    this.decorations.putUp(seasonKey, this.layout, this.pixelRatio, scene.crowdSeed, finishFront);
    this.layers = {
      backdrop: finished(paintLayer(stageY + 4, scenery.paintBackdrop), theme.finishBackdrop),
      foreground: paintForeground ? finished(paintLayer(stageY, paintForeground), theme.finishHanging) : null,
      moon: hasMoon ? paintLayer(stageY, theme.moon.paint) : null,
      entrance: paintLayer(height * scenery.entrance.ground, (canvas) => {
        frontDoor.paint(canvas, this.pixelRatio);
        const ground = height * scenery.entrance.ground;
        this.decorations.paintEntrance(canvas.paint, this.layout, ground, this.pixelRatio, scene.crowdSeed);
        paintSign(canvas, scenery.entrance.sign);
      }),
      vignette: this.paintVignette(),
    };
    this.audience.seat(this.layout, scene.crowdSeed, scenery.seating);
  }

  private still(canvas: HTMLCanvasElement): StillLayer {
    return { canvas, isUnderTheSky: this.place !== null && isOutdoor(this.place.sceneryKey), pixelRatio: this.pixelRatio };
  }

  private paintLayer(height: number, draw: (canvas: Canvas) => void): HTMLCanvasElement {
    const { canvas, paint } = createLayer(this.layout.width, height, this.pixelRatio);
    const scene = this.place?.scene;
    if (scene) draw({ paint, layout: this.layout, scene, random: createRandom(scene.crowdSeed) });
    return canvas;
  }

  private paintVignette(): HTMLCanvasElement {
    const { height, width } = this.layout;
    const { canvas, paint } = createLayer(width, height, 0.5);
    const y = height * 0.45;
    const shade = paint.createRadialGradient(
      width / 2,
      y,
      Math.min(width, height) * 0.3,
      width / 2,
      y,
      Math.max(width, height) * 0.75,
    );
    shade.addColorStop(0, "#07020600");
    shade.addColorStop(0.45, "#07020624");
    shade.addColorStop(1, "#070206e0");
    paint.fillStyle = shade;
    paint.fillRect(0, 0, width, height);
    return canvas;
  }
}
