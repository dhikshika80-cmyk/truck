// Stage 1 and Stage 2 level definitions
// Canvas coordinate space: 1024 x 600

window.LEVELS = [
  {
    id: 1,
    name: 'Upper Monsoon Terraces',
    subtitle: 'Measure the terrace drop (Δh) and drain the flooded spillway.',
    spawn: { x: 70, y: 150 },
    platforms: [
      // Upper terrace
      { x: 0, y: 210, w: 300, h: 390, type: 'terrace' },
      // Mid step
      { x: 300, y: 310, w: 230, h: 290, type: 'terrace' },
      // Lower spillway floor (initially flooded!)
      { x: 530, y: 460, w: 290, h: 140, type: 'terrace' },
      // Exit terrace
      { x: 820, y: 380, w: 204, h: 220, type: 'terrace' },
      // Stepping stone
      { x: 750, y: 420, w: 70, h: 40, type: 'stone' }
    ],
    // Water basins controlled by sluices
    basins: [
      {
        id: 'spillway',
        x: 530,
        y: 350,
        w: 290,
        h: 110,
        initialLevel: 1.0, // 1.0 = full, 0.0 = drained
        targetLevel: 1.0,
        drained: false
      }
    ],
    // Barometric / Hypsometer stations
    stations: [
      {
        id: 'upper_tube',
        label: 'Upper Barometric Tube',
        x: 200,
        y: 210,
        elevation: 420, // meters
        pressure: 963.2 // hPa
      },
      {
        id: 'mid_tube',
        label: 'Mid-Terrace Tube',
        x: 420,
        y: 310,
        elevation: 385, // meters -> Δh = 35 m
        pressure: 967.4
      }
    ],
    // Mechanical Puzzle Ring
    ringPuzzle: {
      id: 'sluice_lock_1',
      x: 470,
      y: 310,
      label: 'Terrace Sluice Lock',
      requiresDelta: 35,
      rings: [
        { label: 'Tens (m)', values: [10, 20, 30, 40, 50, 60], targetIndex: 2, currentIndex: 0 },
        { label: 'Ones (m)', values: [0, 2, 5, 8], targetIndex: 2, currentIndex: 1 }
      ],
      solved: false,
      controlsBasin: 'spillway',
      drainTo: 0.15
    },
    // Sluice gate visual
    sluiceGates: [
      { x: 522, y: 270, w: 16, h: 90, open: false, linkedPuzzle: 'sluice_lock_1' }
    ],
    exit: { x: 920, y: 316, w: 48, h: 64 }
  },
  {
    id: 2,
    name: 'The Vertical Shaft & Deep Sluice',
    subtitle: 'Measure the shaft differential, align 3 rings, and float the surveyor lift.',
    spawn: { x: 65, y: 120 },
    platforms: [
      // Top left ledge
      { x: 0, y: 180, w: 260, h: 420, type: 'terrace' },
      // Mid-left shaft landing
      { x: 260, y: 320, w: 150, h: 280, type: 'terrace' },
      // Deep shaft floor
      { x: 410, y: 510, w: 240, h: 90, type: 'terrace' },
      // Right shaft wall
      { x: 650, y: 240, w: 140, h: 360, type: 'terrace' },
      // Summit shrine exit terrace
      { x: 790, y: 170, w: 234, h: 430, type: 'terrace' }
    ],
    basins: [
      {
        id: 'deep_shaft',
        x: 410,
        y: 255,
        w: 240,
        h: 255,
        initialLevel: 0.1, // starts nearly empty
        targetLevel: 0.1,
        drained: true
      }
    ],
    // Floating platform inside the vertical shaft
    floats: [
      {
        id: 'shaft_lift',
        basinId: 'deep_shaft',
        x: 465,
        w: 130,
        h: 18
      }
    ],
    stations: [
      {
        id: 'shaft_top',
        label: 'Upper Shaft Hypsometer',
        x: 165,
        y: 180,
        elevation: 510,
        pressure: 952.8
      },
      {
        id: 'shaft_bottom',
        label: 'Deep Shaft Tube',
        x: 335,
        y: 320,
        elevation: 448, // Δh = 62 m
        pressure: 960.1
      }
    ],
    ringPuzzle: {
      id: 'sluice_lock_2',
      x: 380,
      y: 320,
      label: 'Deep Shaft Sluice Ring',
      requiresDelta: 62,
      rings: [
        { label: 'Tens (m)', values: [40, 50, 60, 70], targetIndex: 2, currentIndex: 0 },
        { label: 'Ones (m)', values: [0, 2, 4, 6, 8], targetIndex: 1, currentIndex: 3 },
        { label: 'Seal', values: ['LOW', 'MID', 'HIGH'], targetIndex: 2, currentIndex: 0 }
      ],
      solved: false,
      controlsBasin: 'deep_shaft',
      drainTo: 0.92 // fills the shaft!
    },
    sluiceGates: [
      { x: 405, y: 240, w: 14, h: 80, open: false, linkedPuzzle: 'sluice_lock_2' }
    ],
    exit: { x: 900, y: 106, w: 48, h: 64 }
  }
];
