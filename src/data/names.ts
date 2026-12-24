import { Region } from '../types';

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

export const TEAM_PRESETS = [
  {
    name: 'Skyline Esports',
    abbrev: 'SKY',
    region: 'NA' as Region,
    color: '#00D2FF',
    secondaryColor: '#3A86EF',
    hype: 0.85,
  },
  {
    name: 'Ironclad Gaming',
    abbrev: 'ICG',
    region: 'NA' as Region,
    color: '#FF4B4B',
    secondaryColor: '#2B2D42',
    hype: 0.78,
  },
  {
    name: 'Nova Syndicate',
    abbrev: 'NVA',
    region: 'EU' as Region,
    color: '#7209B7',
    secondaryColor: '#4361EE',
    hype: 0.82,
  },
  {
    name: 'Crimson Vanguard',
    abbrev: 'CRV',
    region: 'EU' as Region,
    color: '#F72585',
    secondaryColor: '#B5179E',
    hype: 0.80,
  },
  {
    name: 'Aether Collective',
    abbrev: 'AET',
    region: 'KR' as Region,
    color: '#4CC9F0',
    secondaryColor: '#4895EF',
    hype: 0.92,
  },
  {
    name: 'Obsidian Esports',
    abbrev: 'OBS',
    region: 'KR' as Region,
    color: '#212529',
    secondaryColor: '#6C757D',
    hype: 0.88,
  },
  {
    name: 'Valkyrie Gaming',
    abbrev: 'VLK',
    region: 'CN' as Region,
    color: '#FFB703',
    secondaryColor: '#FB8500',
    hype: 0.90,
  },
  {
    name: 'Monarch Esports',
    abbrev: 'MNC',
    region: 'CN' as Region,
    color: '#3A0CA3',
    secondaryColor: '#7209B7',
    hype: 0.86,
  },
  {
    name: 'Tempest Nine',
    abbrev: 'T9',
    region: 'BR' as Region,
    color: '#06D6A0',
    secondaryColor: '#1B4332',
    hype: 0.75,
  },
  {
    name: 'Solstice Gaming',
    abbrev: 'SOL',
    region: 'LATAM' as Region,
    color: '#FF8800',
    secondaryColor: '#FFD000',
    hype: 0.72,
  },
];
