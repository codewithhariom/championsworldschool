import { DOCUMENT, ViewportScroller } from '@angular/common';
import { Component, effect, inject, input, signal } from '@angular/core';
import { bootstrapApplication } from '@angular/platform-browser';
import { AdminPage } from './admin';
import { SocialLinks } from './social-links';
import { AdminLoginPage, requireAdmin } from './admin-login';

import { provideRouter, RouterLink, RouterLinkActive, RouterOutlet, withInMemoryScrolling } from '@angular/router';

type GalleryPhoto = { src: string; alt: string; title: string };

const campusPhotos = [
  { src: 'gallery/campus-front.png', alt: 'School building and open entrance gate', title: 'School campus', position: 'center' },
  { src: 'gallery/campus-gate.png', alt: 'View from the school gate toward the main entrance', title: 'Main entrance', position: 'center' },
];

const schoolPhotos = [
  { src: 'gallery/library.jpg', alt: 'Library shelves filled with books', title: 'Library', position: 'center' },
  { src: 'gallery/basketball.jpg', alt: 'Basketball court and hoop', title: 'Sports', position: 'center' },
  { src: 'gallery/art.jpg', alt: 'Paintbrushes and art supplies', title: 'Visual arts', position: 'center' },
  { src: 'gallery/learning.jpg', alt: 'Student writing at a desk', title: 'Classroom learning', position: 'center' },
  { src: 'gallery/science.jpg', alt: 'Researchers working in a science laboratory', title: 'Science lab', position: 'center' },
];

const homeSlides = [
  { photo: campusPhotos[0], heading: 'Room to grow.', description: 'A school day with room for big questions, muddy shoes, and the joy of figuring something out together.' },
  { photo: schoolPhotos[0], heading: 'Follow your curiosity.', description: 'Find a new story, explore an idea, or make time for quiet reading.' },
  { photo: schoolPhotos[1], heading: 'Make time to play.', description: 'Learn new skills and build confidence through sports and movement.' },
];

@Component({
  selector: 'app-root',
  imports: [RouterLink, RouterLinkActive, RouterOutlet],
  templateUrl: './school.html',
})
class SchoolWebsite {
  protected readonly menuOpen = signal(false);
  protected readonly socialLinks = inject(SocialLinks);

  constructor() {
    void this.socialLinks.load();
  }
}

@Component({
  selector: 'app-gallery-slider',
  templateUrl: './gallery-slider.html',
})
class GallerySlider {
  readonly allowEnlarge = input(false);
  protected readonly enlargedPhoto = signal<GalleryPhoto | null>(null);

  protected enlarge(photo: GalleryPhoto, viewer: HTMLDialogElement): void {
    this.enlargedPhoto.set(photo);
    viewer.showModal();
  }

  protected readonly groups = [
    { title: 'Campus', photos: campusPhotos, index: signal(0) },
    {
      title: 'Learning',
      photos: [
        { src: 'gallery/classroom.png', alt: 'Students seated at desks in a school classroom', title: 'Our classroom', position: 'center' },
        schoolPhotos[0], schoolPhotos[3], schoolPhotos[4],
      ],
      index: signal(0),
    },
    {
      title: 'School life',
      photos: [
        { src: 'gallery/festival-of-lights.png', alt: 'Students and teachers gathered around a rangoli at the Festival of Lights', title: 'Festival of Lights', position: 'center' },
        schoolPhotos[1], schoolPhotos[2],
      ],
      index: signal(0),
    },
  ];

  protected movePhoto(group: (typeof this.groups)[number], offset: number): void {
    const count = group.photos.length;
    group.index.update(index => (index + offset + count) % count);
  }
}

@Component({
  imports: [RouterLink, GallerySlider],
  templateUrl: './home.html',
})
class HomePage {
  private readonly window = inject(DOCUMENT).defaultView;
  protected readonly slides = homeSlides;
  protected readonly director = signal({ directorName: '', directorBio: '' });
  protected readonly slideIndex = signal(0);
  protected readonly autoplay = !this.window?.matchMedia('(prefers-reduced-motion: reduce)').matches;
  protected readonly hovering = signal(false);

  constructor() {
    void this.loadDirector();
    effect(onCleanup => {
      const window = this.window;
      const index = this.slideIndex();
      if (window && this.autoplay && !this.hovering()) {
        const timer = window.setTimeout(() => this.slideIndex.set((index + 1) % this.slides.length), 5000);
        onCleanup(() => window.clearTimeout(timer));
      }
    });
  }

  private async loadDirector(): Promise<void> {
    try {
      const response = await fetch('/api/director');
      if (response.ok) this.director.set(await response.json());
    } catch {
      // The rest of the homepage stays available when the profile cannot load.
    }
  }

  protected moveSlide(offset: number): void {
    this.slideIndex.update(index => (index + offset + this.slides.length) % this.slides.length);
  }

  protected readonly programs = [
    { name: 'Early Years', ages: 'Ages 4–6', text: 'Play, stories, and outdoor discovery make the first years of school a place to ask questions and build confidence.' },
    { name: 'Primary School', ages: 'Ages 6–11', text: 'Build strong foundations in reading, mathematics, and science through projects that connect subjects.' },
    { name: 'Middle School', ages: 'Ages 11–14', text: 'Explore new interests through lab work, creative projects, and opportunities to take responsibility in the school community.' },
  ];

  protected readonly questions = [
    { question: 'What happens during a school visit?', answer: 'A typical visit includes a campus tour, a look inside classrooms, and time to ask about the curriculum and daily routines.' },
    { question: 'What should families prepare before applying?', answer: 'Have your child’s recent school reports handy, along with any information that will help the school understand their learning needs.' },
    { question: 'What should I ask about during the tour?', answer: 'Ask about class sizes, student support, transport, activities, and what a typical school day looks like in your child’s year group.' },
  ];
}

@Component({
  templateUrl: './contact.html',
})
class ContactPage {
  protected readonly contact = signal<{ email: string; phone: string; address: string } | null>(null);
  protected readonly error = signal('');
  protected readonly sending = signal(false);
  protected readonly sent = signal(false);
  protected readonly submitError = signal('');

  constructor() {
    void this.loadContact();
  }

  protected async loadContact(): Promise<void> {
    this.error.set('');
    try {
      const response = await fetch('/api/contact');
      if (!response.ok) throw new Error();
      const { email, phone, address } = await response.json();
      this.contact.set({ email, phone, address });
    } catch {
      this.error.set('Could not load the school contact details.');
    }
  }

  protected async sendInquiry(form: HTMLFormElement): Promise<void> {
    if (this.sending()) return;
    const inquiry = Object.fromEntries(new FormData(form));
    this.sending.set(true);
    this.sent.set(false);
    this.submitError.set('');
    try {
      const response = await fetch('/api/contact', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(inquiry),
      });
      if (!response.ok) {
        const result = await response.json();
        this.submitError.set(result.message ?? 'Could not send your inquiry.');
        return;
      }
      if (response.status !== 201) throw new Error();
      form.reset();
      this.sent.set(true);
    } catch {
      this.submitError.set('Could not send your inquiry. Please try again.');
    } finally {
      this.sending.set(false);
    }
  }

}

@Component({
  imports: [GallerySlider],
  templateUrl: './gallery.html',
})
class GalleryPage {}

bootstrapApplication(SchoolWebsite, {
  providers: [
    provideRouter(
      [
        { path: '', component: HomePage, title: 'Champions World School' },
        { path: 'gallery', component: GalleryPage, title: 'Gallery | Champions World School' },
        { path: 'contact', component: ContactPage, title: 'Contact Us | Champions World School' },
        { path: 'admin/login', component: AdminLoginPage, title: 'Admin sign-in | Champions World School' },
        { path: 'admin', component: AdminPage, canActivate: [requireAdmin], title: 'Administration | Champions World School' },
        { path: '**', redirectTo: '' },
      ],
      withInMemoryScrolling({ anchorScrolling: 'enabled', scrollPositionRestoration: 'enabled' }),
    ),
  ],
}).then(app => {
  const document = app.injector.get(DOCUMENT);
  const header = document.querySelector('.site-header');
  app.injector.get(ViewportScroller).setOffset(() => [0, header?.getBoundingClientRect().height ?? 0]);
}).catch(error => console.error(error));
