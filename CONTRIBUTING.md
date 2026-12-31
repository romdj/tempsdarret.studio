# Contributing to Temps D'arrêt Studio

## Overview
Thank you for contributing to the photographer portfolio and client portal platform. This guide helps you understand our monorepo structure and development practices.

## 📋 Quick Start

1. **Clone** the repository (no forking needed)
2. **Work directly on `dev`** with short-lived feature branches (< 1 day)
3. **Use conventional commits** for all changes
4. **Push frequently** to `dev` (multiple times per day)
5. **Use feature flags** for incomplete features

## 🏗️ Project Structure

This is a **monorepo** containing multiple TypeScript packages:

```
tempsdarret.studio/
├── frontend/              # SvelteKit portfolio & client portal
├── services/             # Node.js microservices
│   ├── user-service/     # Authentication & user management
│   ├── invitation-service/   # Magic link invitations
│   ├── shoot-service/    # Shoots & galleries
│   ├── file-service/     # Photo storage & processing
│   ├── portfolio-service/# Public portfolio curation
│   └── notification-service/ # Email communications
├── packages/
│   ├── shared/           # Common types & utilities
│   ├── models/           # API contracts (TypeSpec)
│   └── events/           # Event contracts (AsyncAPI)
├── infrastructure/      # Kong gateway, Kafka & deployment configs
└── dev-tools/          # Development utilities
```

## 🌳 Trunk-Based Development

We use **Trunk-Based Development** for fast iteration and continuous delivery.

### Branch Strategy

| Branch Type | Purpose | Lifespan | Example |
|-------------|---------|----------|---------|
| `dev` | The trunk: all work lands here | Permanent | `dev` |
| `main` | Reserved for continuous deployment | Permanent | `main` |
| Feature | Short-lived development | < 1 day | `feat/portfolio-filtering` |
| Hotfix | Critical production fixes | < 2 hours | `hotfix/security-patch` |

`main` will deploy automatically once the infrastructure is ready. Until then,
work is merged to `dev`, and `dev` goes to `main` only when the owner decides.

### Key Principles

- **All commits to `dev` must pass CI/CD**
- **Feature branches live < 24 hours**
- **Use feature flags for incomplete features**
- **Push to `dev` multiple times per day**
- **No long-lived feature branches**
- **Pull requests stay small**: 30 files at most, or about a 5 minute read. Split anything larger

## 🚀 Development Process

### Prerequisites
- Node.js ≥24.0.0
- pnpm ≥10.0.0 (npm is refused)
- Docker (for local development)

### Setup
```bash
# Clone and install
git clone https://github.com/romdj/tempsdarret.studio.git
cd tempsdarret.studio
pnpm install

# Build the shared packages first
pnpm run build
```

### Trunk-Based Development Workflow

```bash
# Start from latest dev
git checkout dev
git pull origin dev

# Option 1: Work directly on dev (preferred for small changes)
# Make changes and commit frequently
git commit -m "feat(portfolio): add client favorite marking system"
git push origin dev

# Option 2: Short-lived feature branch (max 1 day)
git checkout -b feat/client-gallery-improvements
# Work, commit, and merge same day
git checkout dev && git merge feat/client-gallery-improvements
git branch -d feat/client-gallery-improvements
git push origin dev
```

### Development with Conventional Commits

Use [Conventional Commits](https://www.conventionalcommits.org/) format:

```bash
# Features (minor version bump)
git commit -m "feat(portfolio): add client favorite marking system"
git commit -m "feat(file-service): implement multi-resolution processing"

# Bug fixes (patch version bump)
git commit -m "fix(auth): resolve magic link expiration edge case"
git commit -m "fix(frontend): correct gallery image loading on mobile"

# Breaking changes (major version bump)
git commit -m "feat!: redesign project access API"

# Other types
git commit -m "docs(api): update authentication flow documentation"
git commit -m "test(user-service): add integration tests for magic links"
git commit -m "chore: update dependencies to latest versions"
git commit -m "refactor(shoot-service): simplify project creation logic"
```

### Local Validation

Before pushing, run our validation suite:

```bash
# Quick validation (runs automatically on commit)
pnpm run lint
pnpm run check
pnpm test

# Build validation
pnpm run build
```

### Feature Flags for Incomplete Features

For incomplete features that need multiple commits, use feature flags:

```typescript
// Example: Feature flag in configuration
const FEATURES = {
  ENABLE_NEW_GALLERY_UI: process.env.ENABLE_NEW_GALLERY_UI === 'true',
  ADVANCED_FILTERING: process.env.ADVANCED_FILTERING === 'true'
};

// Usage in components
if (FEATURES.ENABLE_NEW_GALLERY_UI) {
  // New gallery component
} else {
  // Existing gallery component
}
```

**Trunk-Based Requirements:**
- ✅ All commits to `dev` must pass CI/CD
- ✅ Feature branches live < 24 hours
- ✅ Use feature flags for multi-commit features
- ✅ Push frequently (multiple times per day)
- ✅ Tests included for all changes

## 🛠️ Development Commands

### Essential Commands

```bash
# Development (only for implemented workspaces)
cd frontend && pnpm run dev          # Start frontend development
cd services/user-service && pnpm run dev    # Start specific service
cd packages/shared && pnpm run dev            # Watch shared package

# Quality Assurance
pnpm run lint                        # Lint implemented workspaces
pnpm run check                       # Type checking
pnpm test                           # Run tests for implemented workspaces

# Building
pnpm run build                      # Build all implemented workspaces
cd packages/shared && pnpm run build         # Build specific workspace
```

### Workspace-Specific Development

```bash
# Work in appropriate workspace
cd frontend && pnpm run dev          # Frontend changes
cd services/portfolio-service && pnpm run dev    # Service changes
cd packages/shared && pnpm run dev            # Shared utilities
```

## 📝 Code Standards

### TypeScript
```typescript
// ✅ Good: Explicit types, readonly interfaces
interface ProjectImage {
  readonly id: string;
  readonly url: string;
  readonly metadata: ImageMetadata;
}

// ❌ Bad: Any types, mutable interfaces
interface ProjectImage {
  id: any;
  url: string;
  metadata: any;
}
```

### Photography Domain Patterns
```typescript
// ✅ Good: Unified project model for all photography types
interface Project {
  readonly id: string;
  readonly category: 'weddings' | 'portraits' | 'corporate' | 'landscapes';
  readonly client: {
    readonly name?: string;
    readonly email?: string;
    readonly company?: CompanyInfo; // Only for professional events
  };
}

// ✅ Good: Multi-resolution file handling
interface ProjectImage {
  readonly paths: {
    readonly original: string;   // 25MB+ RAW files
    readonly high: string;       // 2-5MB desktop quality
    readonly medium: string;     // 500KB-1MB mobile
    readonly thumb: string;      // 50-100KB thumbnails
  };
}
```

### Error Handling
```typescript
// ✅ Good: Typed errors with context
class ValidationError extends Error {
  constructor(
    message: string,
    public readonly field: string,
    public readonly value: unknown
  ) {
    super(message);
    this.name = 'ValidationError';
  }
}
```

## 🏛️ Architecture Guidelines

### Service Communication
- **Synchronous**: REST APIs via API Gateway for user-facing operations
- **Asynchronous**: Kafka events for background processing
- **File Access**: Direct serving with authentication middleware

### Photography-Specific Patterns
- **Unified Project Model**: All photography types use same schema
- **Client vs Portfolio Separation**: Private client delivery vs public marketing
- **Multi-Resolution Strategy**: Automatic generation of 4 image sizes
- **Magic Link Access**: Passwordless authentication for clients
- **Self-Hosted Files**: Local storage for cost control

### Data Flow
```
Frontend → API Gateway → Services → Database/Files
                     ↓
                   Kafka Events → Background Processing
```

## 🧪 Testing Guidelines

### Test Requirements
- **New features** must include tests
- **Bug fixes** should include regression tests
- **Tests** live in each package's `tests/` folder (`test/` in `packages/shared`), and next to the source in `frontend/`. Everything runs with Vitest

### Test Types
```bash
# Unit tests for implemented workspaces
cd packages/shared && pnpm test
cd services/user-service && pnpm test

# Integration tests (when services are implemented)
cd services/user-service && pnpm run test:integration
```

## 📦 Photography Business Context

Understanding the photography workflow helps with better contributions:

### Client Workflow
1. **Project Creation**: Admin creates project (wedding, portrait, corporate)
2. **Photo Upload**: Bulk upload of 25MB+ RAW files
3. **Processing**: Generate 4 resolutions (thumb/medium/high/original)
4. **Client Invitation**: Send magic link for secure gallery access
5. **Client Access**: View and download via `/portfolio?ref=xyz`
6. **Portfolio Curation**: Select best work for public showcase

### Technical Considerations
- **Large Files**: Handle 25MB+ photos efficiently with streaming
- **Client Privacy**: Secure, isolated access to project galleries
- **Mobile Experience**: Clients primarily view on mobile devices
- **Self-Hosted**: Cost control for 150GB+ photo collections
- **Professional Workflow**: Admin tools for bulk operations

## 🔒 Security Guidelines

- **Never commit secrets** or API keys
- **Client data privacy**: Ensure proper access controls
- **File access**: Validate permissions before serving files
- **Magic links**: Proper expiration and token validation
- **Audit dependencies** regularly (`pnpm audit`)

## 🐛 Reporting Issues

### Bug Reports
Include:
- **Steps to reproduce**
- **Expected vs actual behavior**
- **Environment details** (browser, Node version)
- **Photography workflow context** if applicable

### Feature Requests
Include:
- **Photography business use case**
- **Proposed solution**
- **Client impact considerations**

## 🤝 Code Review Process

### For Authors
- **Self-review** changes before requesting review
- **Test with realistic photo sizes** and quantities
- **Consider mobile experience** for client-facing features
- **Document photography business context**

### For Reviewers
- **Verify photography workflow alignment**
- **Check file handling efficiency**
- **Validate client privacy and security**
- **Test mobile responsiveness**

## 📚 Additional Resources

- [Implementation Roadmap](./implementation_roadmap.md)
- [Rules for agents](./CLAUDE.md)
- [Semantic Versioning](https://semver.org/)
- [Conventional Commits](https://www.conventionalcommits.org/)

## ❓ Getting Help

- **Create an issue** for bugs or questions
- **Check existing documentation** in workspace README files
- **Review roadmaps** for planned features and architecture

---

Thank you for contributing to Temps D'arrêt Studio! 📸