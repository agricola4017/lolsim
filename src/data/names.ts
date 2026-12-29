import { Region, TeamIconId } from '../types';

export const FIRST_NAMES: Record<Region, string[]> = {
  NA: [
    'Tyler', 'Zachary', 'Christian', 'William', 'Brandon', 'Jonathan', 'Lucas', 'Ethan', 'Logan', 'Caleb',
    'Austin', 'Jordan', 'Nathan', 'Justin', 'Dylan', 'Connor', 'Mason', 'Evan', 'Hunter', 'Gavin'
  ],
  EU: [
    'Rasmus', 'Luka', 'Martin', 'Marek', 'Marcin', 'Elias', 'Kacper', 'Yasin', 'Fabian', 'Simon',
    'Jesper', 'Viktor', 'Alex', 'Daniel', 'Emanuele', 'Vincent', 'Maximilian', 'Niklas', 'Théo', 'Matteo'
  ],
  KR: [
    'Sang-hyeok', 'Hyeok-gyu', 'Min-hyung', 'Woo-je', 'Hyeon-jun', 'Ji-hoon', 'Min-seok', 'Hyuk-kyu', 'Si-woo', 'Dong-ha',
    'Geon-bu', 'Chang-dong', 'Jae-hyuk', 'Min-seong', 'Sung-woo', 'Jun-seo', 'Do-hyun', 'Sang-won', 'Jin-woo', 'Young-jin'
  ],
  CN: [
    'Jie', 'Xiang', 'Jia-Hao', 'Tian', 'Zhuo', 'Rui', 'Hao', 'Jun', 'Yi', 'Chen',
    'Ming', 'Wei', 'Feng', 'Bo', 'Qiang', 'Lei', 'Tao', 'Peng', 'Yong', 'Gang'
  ],
  TW: [
    'Kuan-Ting', 'Chun-Wei', 'Chia-Hao', 'Zong-Han', 'Po-Hsiang', 'Yu-Chen', 'Wei-Cheng', 'Hao-Ting', 'Jia-Wei', 'Bo-Yuan',
    'Yi-Hsuan', 'Kuan-Yu', 'Sheng-Kai', 'Chun-Hao', 'Ting-Wei', 'Hung-Jen', 'Zhi-Hao', 'Yuan-Chieh', 'Cheng-Hsien', 'Min-Hsiung'
  ],
  VN: [
    'Thanh', 'Vinh', 'Khoa', 'Tuan', 'Huy', 'Minh', 'Nam', 'Hoang', 'Dung', 'Phuc',
    'Quan', 'Long', 'Son', 'Khang', 'Dat', 'Bao', 'Tung', 'Phuong', 'Viet', 'Hai'
  ],
  BR: [
    'Gabriel', 'Lucas', 'Matheus', 'Guilherme', 'Felipe', 'Leonardo', 'Gustavo', 'Rafael', 'Daniel', 'Bruno',
    'Thiago', 'Vinicius', 'Rodrigo', 'Alexandre', 'Diego', 'Caio', 'Vitor', 'Igor', 'Murilo', 'Enzo'
  ],
  JP: [
    'Ren', 'Haruto', 'Yuki', 'Souta', 'Daiki', 'Kaito', 'Sho', 'Ryoma', 'Takumi', 'Kenji',
    'Hiroki', 'Riku', 'Asahi', 'Taiga', 'Sora', 'Yuto', 'Kazuma', 'Tatsuya', 'Naoki', 'Shogo'
  ],
  OCE: [
    'Jack', 'Lachlan', 'Cooper', 'Riley', 'Liam', 'Noah', 'Ethan', 'Lucas', 'Mason', 'Harrison',
    'Oliver', 'Samuel', 'Thomas', 'Joshua', 'Archie', 'Oscar', 'Charlie', 'Henry', 'Leo', 'Max'
  ],
  TR: [
    'Berkay', 'Emre', 'Kaan', 'Can', 'Burak', 'Mert', 'Deniz', 'Kerem', 'Onur', 'Tolga',
    'Eren', 'Batuhan', 'Umut', 'Arda', 'Yigit', 'Alp', 'Cem', 'Oguz', 'Doruk', 'Kutay'
  ],
  LATAM: [
    'Mateo', 'Santiago', 'Sebastian', 'Valentin', 'Joaquin', 'Nicolas', 'Alejandro', 'Tomas', 'Thiago', 'Lucas',
    'Benjamin', 'Agustin', 'Maximiliano', 'Ignacio', 'Felipe', 'Emiliano', 'Dante', 'Franco', 'Bautista', 'Alonso'
  ],
};

export const LAST_NAMES: Record<Region, string[]> = {
  NA: [
    'Smith', 'Johnson', 'Williams', 'Brown', 'Jones', 'Miller', 'Davis', 'Wilson', 'Anderson', 'Taylor',
    'Thomas', 'Moore', 'Jackson', 'Martin', 'Lee', 'Perez', 'Thompson', 'White', 'Harris', 'Sanchez'
  ],
  EU: [
    'Jensen', 'Hansen', 'Larsson', 'Nielsen', 'Müller', 'Schmidt', 'Rossi', 'García', 'Dubois', 'Van Der Berg',
    'Novak', 'Horváth', 'Kovács', 'Petrov', 'Ivanov', 'Svensson', 'Jönsson', 'Wagner', 'Becker', 'Moreau'
  ],
  KR: [
    'Lee', 'Kim', 'Park', 'Choi', 'Jung', 'Kang', 'Cho', 'Yoon', 'Jang', 'Lim',
    'Han', 'Oh', 'Seo', 'Shin', 'Kwon', 'Hwang', 'An', 'Song', 'Jeon', 'Hong'
  ],
  CN: [
    'Wang', 'Li', 'Zhang', 'Liu', 'Chen', 'Yang', 'Huang', 'Zhao', 'Wu', 'Zhou',
    'Xu', 'Sun', 'Ma', 'Zhu', 'Hu', 'Guo', 'He', 'Gao', 'Lin', 'Luo'
  ],
  TW: [
    'Chen', 'Lin', 'Huang', 'Chang', 'Lee', 'Su', 'Wang', 'Tsai', 'Kuo', 'Hsieh',
    'Cheng', 'Chung', 'Yang', 'Tseng', 'Hsu', 'Yeh', 'Chen', 'Lin', 'Chang', 'Huang'
  ],
  VN: [
    'Nguyen', 'Tran', 'Le', 'Pham', 'Hoang', 'Huynh', 'Phan', 'Vu', 'Vo', 'Dang',
    'Bui', 'Do', 'Ho', 'Ngo', 'Duong', 'Ly', 'Trinh', 'Dao', 'Dinh', 'Mai'
  ],
  BR: [
    'Silva', 'Santos', 'Oliveira', 'Souza', 'Rodrigues', 'Ferreira', 'Alves', 'Pereira', 'Lima', 'Gomes',
    'Costa', 'Ribeiro', 'Martins', 'Carvalho', 'Almeida', 'Lopes', 'Soares', 'Fernandes', 'Vieira', 'Barbosa'
  ],
  JP: [
    'Sato', 'Suzuki', 'Takahashi', 'Tanaka', 'Watanabe', 'Ito', 'Yamamoto', 'Nakamura', 'Kobayashi', 'Kato',
    'Yoshida', 'Yamada', 'Sasaki', 'Yamaguchi', 'Matsumoto', 'Inoue', 'Kimura', 'Hayashi', 'Saito', 'Shimizu'
  ],
  OCE: [
    'Smith', 'Jones', 'Williams', 'Brown', 'Wilson', 'Taylor', 'Johnson', 'White', 'Martin', 'Anderson',
    'Thompson', 'Nguyen', 'Thomas', 'Walker', 'Harris', 'Lee', 'Ryan', 'Robinson', 'Kelly', 'King'
  ],
  TR: [
    'Yilmaz', 'Kaya', 'Demir', 'Celik', 'Sahin', 'Yildiz', 'Aydin', 'Ozturk', 'Arslan', 'Dogan',
    'Kilic', 'Aslan', 'Cetin', 'Kara', 'Koc', 'Kurt', 'Ozdemir', 'Simsek', 'Polat', 'Ozkan'
  ],
  LATAM: [
    'Gonzalez', 'Rodriguez', 'Gomez', 'Fernandez', 'Lopez', 'Martinez', 'Perez', 'Sanchez', 'Ramirez', 'Cruz',
    'Flores', 'Gomez', 'Morales', 'Vazquez', 'Jimenez', 'Reyes', 'Diaz', 'Torres', 'Gutierrez', 'Ruiz'
  ],
};

export const GAMER_TAGS: string[] = [
  // Short Punchy & Iconic
  'Faker', 'Caps', 'Ruler', 'Chovy', 'Scout', 'ShowMaker', 'Viper', 'Deft', 'Keria', 'BeryL',
  'Canyon', 'Tarzaned', 'Kanavi', 'Oner', 'Tian', 'Jiejie', 'Bo', 'Pyosik', 'Bwipo', 'Wunder',
  'Zeus', 'Kiin', 'Doran', 'TheShy', 'Nuguri', 'Khan', 'Smeb', 'Marin', 'GimGoon', 'Flandre',
  // Mythic & Sci-Fi
  'Nexus', 'Aether', 'Vortex', 'Phantom', 'Eclipse', 'Zenith', 'Apex', 'Solstice', 'Tempest', 'Horizon',
  'Spectre', 'Valiant', 'Astral', 'Nebula', 'Quasar', 'Pulse', 'Vector', 'Matrix', 'Cypher', 'Protocol',
  'Vertex', 'Helix', 'Quantum', 'Synapse', 'Stellar', 'Paradox', 'Genesis', 'Titan', 'Valkyrie', 'Kinetics',
  // Creative & Esports Style
  'Blaze', 'Frost', 'Storm', 'Shadow', 'Ghost', 'Echo', 'Rift', 'Dash', 'Blitz', 'Slash',
  'Strikers', 'Viper', 'Cobra', 'Raven', 'Falcon', 'Wolf', 'Dragon', 'Phoenix', 'Lion', 'Tiger',
  'Hyper', 'Turbo', 'Mega', 'Ultra', 'Super', 'Alpha', 'Omega', 'Delta', 'Sigma', 'Gamma',
  'Nox', 'Lux', 'Visor', 'Core', 'Node', 'Byte', 'Glitch', 'Static', 'Plasma', 'Ion',
  // Pro Handles
  'Supa', 'Magi', 'Flakked', 'Carzzy', 'Hans Sama', 'Perkz', 'Jankos', 'Perkz', 'Alphari', 'Upset',
  'Humanoid', 'Larssen', 'Nisqy', 'Vetheo', 'Perkz', 'BrokenBlade', 'Inspired', 'Trymbi', 'Mikyx', 'Hylissang',
  'Doublelift', 'Bjergsen', 'Sneaky', 'Jensen', 'Stixxay', 'Biofrost', 'Aphromoo', 'Xmithie', 'Svenskeren', 'Hauntzer',
  'Licorice', 'Blaber', 'Perkz', 'CoreJJ', 'Immortal', 'Pobelter', 'WildTurtle', 'Darshan', 'ZionSpartan', 'Huhi',
  'FBI', 'Danny', 'Jojopyun', 'Bwipo', 'Bjergsen', 'Impact', 'Ssumday', 'Closer', 'Spica', 'Busio',
  // Additional unique tags
  'Aegis', 'Bane', 'Chaos', 'Dusk', 'Enigma', 'Flux', 'Gravity', 'Havoc', 'Ignite', 'Jinx',
  'Karma', 'Loot', 'Mantra', 'Nomad', 'Onyx', 'Prism', 'Rogue', 'Siren', 'Talon', 'Umbra',
  'Vane', 'Warp', 'Xeno', 'Yakuza', 'Zeal', 'Apex', 'Bolt', 'Crush', 'Dawn', 'Edge'
];

export const REGION_COUNTRIES: Record<Region, string[]> = {
  NA: ['United States', 'Canada'],
  EU: ['Denmark', 'Germany', 'Sweden', 'Poland', 'France', 'Spain', 'Italy', 'United Kingdom', 'Netherlands', 'Czech Republic'],
  KR: ['South Korea'],
  CN: ['China', 'Hong Kong', 'Taiwan'],
  TW: ['Taiwan', 'Hong Kong'],
  VN: ['Vietnam'],
  BR: ['Brazil'],
  JP: ['Japan'],
  OCE: ['Australia', 'New Zealand'],
  TR: ['Turkey'],
  LATAM: ['Argentina', 'Mexico', 'Chile', 'Brazil', 'Colombia', 'Peru'],
};

export const TEAM_PRESETS: {
  city: string;
  mascot: string;
  name: string;
  abbrev: string;
  region: Region;
  color: string;
  secondaryColor: string;
  icon: TeamIconId;
  hype: number;
}[] = [
  {
    city: 'Seattle',
    mascot: 'Stormbreakers',
    name: 'Seattle Stormbreakers',
    abbrev: 'SEA',
    region: 'NA',
    color: '#0369a1',
    secondaryColor: '#38bdf8',
    icon: 'storm',
    hype: 0.85,
  },
  {
    city: 'Los Angeles',
    mascot: 'Monarchs',
    name: 'Los Angeles Monarchs',
    abbrev: 'LAX',
    region: 'NA',
    color: '#991b1b',
    secondaryColor: '#fbbf24',
    icon: 'crown',
    hype: 0.82,
  },
  {
    city: 'Paris',
    mascot: 'Koi',
    name: 'Paris Koi',
    abbrev: 'PAR',
    region: 'EU',
    color: '#6d28d9',
    secondaryColor: '#f472b6',
    icon: 'koi',
    hype: 0.83,
  },
  {
    city: 'London',
    mascot: 'Syndicate',
    name: 'London Syndicate',
    abbrev: 'LDN',
    region: 'EU',
    color: '#be123c',
    secondaryColor: '#f8fafc',
    icon: 'syndicate',
    hype: 0.80,
  },
  {
    city: 'Seoul',
    mascot: 'Wardens',
    name: 'Seoul Wardens',
    abbrev: 'SEL',
    region: 'KR',
    color: '#1e3a8a',
    secondaryColor: '#facc15',
    icon: 'warden',
    hype: 0.92,
  },
  {
    city: 'Incheon',
    mascot: 'Kraken',
    name: 'Incheon Kraken',
    abbrev: 'INC',
    region: 'KR',
    color: '#0f172a',
    secondaryColor: '#22d3ee',
    icon: 'kraken',
    hype: 0.88,
  },
  {
    city: 'Beijing',
    mascot: 'Dragons',
    name: 'Beijing Dragons',
    abbrev: 'BEI',
    region: 'CN',
    color: '#1f2937',
    secondaryColor: '#f59e0b',
    icon: 'dragon',
    hype: 0.90,
  },
  {
    city: 'Shenzhen',
    mascot: 'Spectres',
    name: 'Shenzhen Spectres',
    abbrev: 'SHZ',
    region: 'CN',
    color: '#065f46',
    secondaryColor: '#4ade80',
    icon: 'spectre',
    hype: 0.86,
  },
  {
    city: 'São Paulo',
    mascot: 'Forge',
    name: 'São Paulo Forge',
    abbrev: 'SAO',
    region: 'BR',
    color: '#c2410c',
    secondaryColor: '#fde047',
    icon: 'forge',
    hype: 0.76,
  },
  {
    city: 'Mexico City',
    mascot: 'Mirage',
    name: 'Mexico City Mirage',
    abbrev: 'MEX',
    region: 'LATAM',
    color: '#0e7490',
    secondaryColor: '#fdba74',
    icon: 'mirage',
    hype: 0.74,
  },
  {
    city: 'Tokyo',
    mascot: 'Ronin',
    name: 'Tokyo Ronin',
    abbrev: 'TYO',
    region: 'JP',
    color: '#4c0519',
    secondaryColor: '#fda4af',
    icon: 'ronin',
    hype: 0.78,
  },
  {
    city: 'Sydney',
    mascot: 'Riptide',
    name: 'Sydney Riptide',
    abbrev: 'SYD',
    region: 'OCE',
    color: '#115e59',
    secondaryColor: '#fef08a',
    icon: 'riptide',
    hype: 0.72,
  },
  {
    city: 'New York',
    mascot: 'Gryphons',
    name: 'New York Gryphons',
    abbrev: 'NYC',
    region: 'NA',
    color: '#1e293b',
    secondaryColor: '#f59e0b',
    icon: 'gryphon',
    hype: 0.86,
  },
  {
    city: 'Stockholm',
    mascot: 'Valkyries',
    name: 'Stockholm Valkyries',
    abbrev: 'STO',
    region: 'EU',
    color: '#1e40af',
    secondaryColor: '#fde047',
    icon: 'valkyrie',
    hype: 0.81,
  },
  {
    city: 'Ulsan',
    mascot: 'Hawks',
    name: 'Ulsan Hawks',
    abbrev: 'ULS',
    region: 'KR',
    color: '#0f766e',
    secondaryColor: '#fb923c',
    icon: 'hawk',
    hype: 0.85,
  },
  {
    city: 'Guangzhou',
    mascot: 'Phoenix',
    name: 'Guangzhou Phoenix',
    abbrev: 'GZU',
    region: 'CN',
    color: '#9a3412',
    secondaryColor: '#fde047',
    icon: 'phoenix',
    hype: 0.84,
  },
];
