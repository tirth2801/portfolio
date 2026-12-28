export interface SkillCategory {
  title: string;
  icon: string;
  items: string[];
}

export const skillCategories: SkillCategory[] = [
  {
    title: 'Frontend & 3D',
    icon: 'fab fa-react',
    items: [
      'HTML5/CSS3',
      'JavaScript',
      'TypeScript',
      'React / Redux',
      'RxJS',
      'Angular',
      'Next.js',
      'SwiftUI',
      '3D Spatial Visualization',
      'Three.js / WebGL',
    ],
  },
  {
    title: 'Backend, Data & AI',
    icon: 'fas fa-database',
    items: [
      'Python',
      'Java',
      'Node.js',
      'FastAPI',
      'REST APIs',
      'ETL Pipelines',
      'SQL / KQL',
      'PostgreSQL',
      'Cassandra',
      'MongoDB',
      'Microsoft Fabric',
      'Industrial Historian APIs',
      'IBM Maximo',
      'Generative AI Applications',
    ],
  },
  {
    title: 'Leadership & Delivery',
    icon: 'fas fa-users',
    items: [
      'Cross-Functional Team Leadership',
      'Mentorship',
      'Stakeholder & SME Management',
      'Solution Delivery',
      'Agile / Gitflow',
      'Performance & Reliability Testing',
      'AI-Assisted Development',
    ],
  },
];
