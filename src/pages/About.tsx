import { SEO } from "@/components/SEO";
import { Breadcrumbs } from "@/components/Breadcrumbs";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Award, BookOpen, Target, Users } from "lucide-react";
import { generateOrganizationSchema, generateSpeakableSchema, generatePersonSchema } from "@/utils/schemas";
import portrait from "@/assets/dr-deanna-romulus-portrait.webp";
import portraitSmall from "@/assets/dr-deanna-romulus-portrait-small.webp";
const About = () => {
  const breadcrumbsSchema = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    "itemListElement": [{
      "@type": "ListItem",
      "position": 1,
      "name": "Home",
      "item": "https://anamechimarketing.com/"
    }, {
      "@type": "ListItem",
      "position": 2,
      "name": "About",
      "item": "https://anamechimarketing.com/about/"
    }]
  };
  const organizationSchema = generateOrganizationSchema();
  const speakableSchema = generateSpeakableSchema("https://anamechimarketing.com/about/", ['h1', '.founder-bio', '.methodology']);
  const personSchema = generatePersonSchema();
  const expertise = [{
    icon: Target,
    title: "AEO Pioneer",
    description: "Specializing in AI Engine Optimization strategies that get brands cited by LLMs and answer engines."
  }, {
    icon: BookOpen,
    title: "Content Authority",
    description: "Creating EEAT-focused content with structured data, citations, and regular freshness updates."
  }, {
    icon: Users,
    title: "Service Business Focus",
    description: "Specialized in consultants, coaches, and service providers who need to establish thought leadership."
  }, {
    icon: Award,
    title: "Proven Results",
    description: "Client work focused on measurable improvements in AI citations and organic visibility, tracked and reported."
  }];
  return <>
      <SEO title="About ANAMECHI Marketing - AI Engine Optimization Experts" description="Meet Dr. Deanna Romulus and the ANAMECHI team. We install AI Engine Optimization (AEO) systems that make service businesses the trusted authorities AI models and search engines cite." canonical="/about" structuredData={[breadcrumbsSchema, organizationSchema, speakableSchema, personSchema]} />

      <div className="container mx-auto px-4 py-12">
        <Breadcrumbs items={[{
        name: "About",
        href: "/about"
      }]} />

        {/* Hero */}
        <div className="mb-16 text-center">
          <Badge className="mb-4 bg-primary/10 text-primary hover:bg-primary/20">
            Experience • Expertise • Authority • Trust
          </Badge>
          <h1 className="mb-6 text-4xl font-bold text-foreground md:text-5xl">
            Building AI-Citable Authorities
          </h1>
          <p className="mx-auto max-w-3xl text-xl text-muted-foreground">
            ANAMECHI Marketing was founded on a simple mission: make service businesses the trusted authorities that AI models and search engines recommend in their answers.
          </p>
        </div>

        {/* Founder Section */}
        <Card className="mb-16 border-border">
          <CardContent className="p-8 md:p-12">
            <div className="grid items-start gap-x-8 gap-y-6 md:grid-cols-[minmax(0,0.85fr)_minmax(0,1.15fr)] lg:grid-cols-[minmax(0,0.85fr)_minmax(0,1.25fr)_minmax(0,0.95fr)] lg:gap-x-10">
              <header className="md:col-start-2 md:row-start-1">
                <h2 className="mb-2 text-3xl font-bold text-foreground">
                  Meet Dr. Deanna Romulus
                </h2>
                <p className="text-lg text-foreground">
                  Founder, ANAMECHI Marketing
                </p>
              </header>
              <img
                src={portrait}
                srcSet={portraitSmall + " 400w, " + portrait + " 800w"}
                sizes="(min-width: 1280px) 352px, (min-width: 1024px) 284px, (min-width: 768px) 320px, 384px"
                width={800}
                height={1000}
                alt="Dr. Deanna Romulus in a magenta blazer"
                className="h-auto w-full max-w-sm justify-self-center rounded-lg border border-border md:col-start-1 md:row-start-1 md:row-span-2"
              />
              <div className="founder-bio md:col-start-2 md:row-start-2">
                <p className="mb-4 text-muted-foreground">
                  Dr. Deanna Romulus founded ANAMECHI Marketing after recognizing the seismic shift in how people discover experts and services. With the rise of ChatGPT, Gemini, Perplexity, and other AI models, traditional SEO was no longer enough.
                </p>
                <p className="mb-4 text-muted-foreground">
                  Drawing on years of experience in digital marketing, content strategy, and marketing automation, Dr. Romulus developed the AEO methodology, a comprehensive approach that combines structured data, EEAT principles, and citation-worthy content to position brands as AI-recommended authorities.
                </p>
                <p className="text-muted-foreground">
                  Today, ANAMECHI Marketing serves consultants, coaches, and service businesses worldwide, building the structured authority that earns AI citations and a durable online presence.
                </p>
              </div>
              <div className="grid gap-4 md:col-span-2 md:grid-cols-2 lg:col-span-1 lg:col-start-3 lg:row-start-1 lg:row-span-2 lg:grid-cols-1">
                <div className="rounded-lg bg-gradient-primary p-6 text-primary-foreground">
                  <h3 className="mb-2 text-xl font-semibold">Credentials & Experience</h3>
                  <ul className="space-y-2 text-sm">
                    <li>• Certified Artificial Intelligence Consultant</li>
                    <li>• EdD in Educational Leadership</li>
                    <li>• Master of Business Administration (MBA)</li>
                    <li>• Author of Systems Before Scale™</li>
                    <li>• Business strategist, systems architect, and speaker</li>
                  </ul>
                </div>
                <div className="rounded-lg bg-accent/10 p-6 border border-accent/20">
                  <h3 className="mb-2 text-xl font-semibold text-foreground">Connect</h3>
                  <ul className="space-y-2 text-sm text-muted-foreground">
                    <li>• <a href="https://www.linkedin.com/in/deannaromulusmba/" target="_blank" rel="noopener noreferrer" className="text-primary hover:underline">Dr. Deanna on LinkedIn</a></li>
                    <li>• <a href="https://x.com/DrRomulusMBA" target="_blank" rel="noopener noreferrer" className="text-primary hover:underline">Dr. Deanna on X</a></li>
                    <li>• <a href="https://www.youtube.com/@ANAMECHIMarketing" target="_blank" rel="noopener noreferrer" className="text-primary hover:underline">ANAMECHI Marketing on YouTube</a></li>
                  </ul>
                </div>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Expertise Grid */}
        <div className="mb-16">
          <h2 className="mb-12 text-center text-3xl font-bold text-foreground">
            Our Core Expertise
          </h2>
          <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-4">
            {expertise.map(item => <Card key={item.title} className="border-border">
                <CardHeader>
                  <div className="mb-4 inline-flex h-12 w-12 items-center justify-center rounded-lg bg-primary/10">
                    <item.icon className="h-6 w-6 text-primary" />
                  </div>
                  <CardTitle className="text-xl">{item.title}</CardTitle>
                </CardHeader>
                <CardContent>
                  <p className="text-muted-foreground">{item.description}</p>
                </CardContent>
              </Card>)}
          </div>
        </div>

        {/* Methodology */}
        <Card className="border-border bg-gradient-subtle">
          <CardContent className="p-8 md:p-12">
            <h2 className="mb-6 text-3xl font-bold text-foreground">
              The ANAMECHI Methodology
            </h2>
            <div className="grid gap-8 md:grid-cols-3">
              <div>
                <h3 className="mb-3 text-xl font-semibold text-foreground">1. Foundation</h3>
                <p className="text-muted-foreground">
                  Technical infrastructure, structured data implementation, and citation hygiene to ensure AI models can discover and trust your content.
                </p>
              </div>
              <div>
                <h3 className="mb-3 text-xl font-semibold text-foreground">2. Authority</h3>
                <p className="text-muted-foreground">
                  EEAT-focused content creation, expert reviewer network, case studies, and digital PR to establish credibility and expertise.
                </p>
              </div>
              <div>
                <h3 className="mb-3 text-xl font-semibold text-foreground">3. Optimization</h3>
                <p className="text-muted-foreground">
                  Continuous monitoring, freshness updates, performance tracking, and citation health audits to maintain and improve AI visibility.
                </p>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>
    </>;
};
export default About;