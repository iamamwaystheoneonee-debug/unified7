terraform {
  required_version = ">= 1.6"
  required_providers {
    google = {
      source  = "hashicorp/google"
      version = "~> 6.0"
    }
    random = {
      source  = "hashicorp/random"
      version = "~> 3.6"
    }
  }
}

variable "project_id" { type = string }
variable "region" {
  type    = string
  default = "northamerica-northeast1"
}
variable "image" {
  type        = string
  description = "Immutable OCI image digest built from the reviewed application."
  validation {
    condition     = can(regex("@sha256:[a-f0-9]{64}$", var.image))
    error_message = "Supply an immutable image reference."
  }
}
variable "database_user" {
  type    = string
  default = "unified7_app"
  validation {
    condition     = can(regex("^[a-z][a-z0-9_]{0,62}$", var.database_user))
    error_message = "Use a PostgreSQL-compatible lowercase service user name."
  }
}
variable "admin_email" {
  type = string
  validation {
    condition     = can(regex("^[^[:space:]@]+@[^[:space:]@]+\\.[^[:space:]@]+$", var.admin_email))
    error_message = "Set the owner administrator email address."
  }
}
variable "runtime_enabled" {
  type        = bool
  default     = false
  description = "Enable only after preparing the PostgreSQL schema and verifying the restored ledger."
}
variable "runtime_secrets" {
  description = "Environment name to existing Secret Manager secret ID. Values belong in Secret Manager."
  type        = map(string)
  validation {
    condition     = alltrue([for key in ["JWT_SECRET", "SOVEREIGN_DB_ENCRYPTION_KEY", "SOVEREIGN_ENCRYPTION_KEY"] : contains(keys(var.runtime_secrets), key)]) && alltrue([for key in keys(var.runtime_secrets) : can(regex("^[A-Z][A-Z0-9_]*$", key)) && !contains(["PGHOST", "PGPORT", "PGDATABASE", "PGUSER", "PGPASSWORD", "SOVEREIGN_LEDGER_BACKEND", "SOVEREIGN_DISABLE_SCHEDULERS", "SOVEREIGN_ADMIN_EMAILS"], key)])
    error_message = "Map the session and encryption secrets using valid environment names. Database password is generated and stored separately."
  }
}

provider "google" {
  project = var.project_id
  region  = var.region
}

resource "google_project_service" "apis" {
  for_each = toset(["run.googleapis.com", "sqladmin.googleapis.com", "secretmanager.googleapis.com", "monitoring.googleapis.com", "artifactregistry.googleapis.com"])
  service = each.value
  disable_on_destroy = false
}

resource "google_service_account" "app" {
  account_id   = "unified7-portable"
  display_name = "UNIFIED7 portable runtime"
}

resource "google_project_iam_member" "sql" {
  project = var.project_id
  role   = "roles/cloudsql.client"
  member = "serviceAccount:${google_service_account.app.email}"
}

resource "google_secret_manager_secret_iam_member" "runtime" {
  for_each  = toset(values(var.runtime_secrets))
  secret_id = each.value
  role      = "roles/secretmanager.secretAccessor"
  member    = "serviceAccount:${google_service_account.app.email}"
  depends_on = [google_project_service.apis]
}

resource "random_password" "database" {
  length  = 48
  special = false
}

resource "google_secret_manager_secret" "database_password" {
  secret_id = "unified7-portable-database-password"
  replication {
    auto {}
  }
  depends_on = [google_project_service.apis]
}

resource "google_secret_manager_secret_version" "database_password" {
  secret      = google_secret_manager_secret.database_password.id
  secret_data = random_password.database.result
}

resource "google_secret_manager_secret_iam_member" "database_password" {
  secret_id = google_secret_manager_secret.database_password.secret_id
  role      = "roles/secretmanager.secretAccessor"
  member    = "serviceAccount:${google_service_account.app.email}"
  depends_on = [google_project_service.apis]
}

resource "google_sql_database_instance" "ledger" {
  name                = "unified7-portable-ledger"
  database_version    = "POSTGRES_16"
  region              = var.region
  deletion_protection = true
  settings {
    tier                    = "db-custom-1-3840"
    edition                 = "ENTERPRISE"
    availability_type       = "ZONAL"
    disk_autoresize         = true
    deletion_protection_enabled = true
    ip_configuration {
      ipv4_enabled = true
      ssl_mode     = "ENCRYPTED_ONLY"
    }
    backup_configuration {
      enabled                        = true
      point_in_time_recovery_enabled = true
      transaction_log_retention_days = 7
    }
  }
  depends_on = [google_project_service.apis]
}

resource "google_sql_database" "ledger" {
  name     = "unified7"
  instance = google_sql_database_instance.ledger.name
}

resource "google_sql_user" "app" {
  name     = var.database_user
  instance = google_sql_database_instance.ledger.name
  password = random_password.database.result
}

resource "google_cloud_run_v2_service" "app" {
  count               = var.runtime_enabled ? 1 : 0
  name                = "unified7-portable"
  location            = var.region
  deletion_protection = true
  ingress             = "INGRESS_TRAFFIC_ALL"

  template {
    service_account = google_service_account.app.email
    scaling {
      max_instance_count = 1
    }
    max_instance_request_concurrency = 1
    volumes {
      name = "cloudsql"
      cloud_sql_instance {
        instances = [google_sql_database_instance.ledger.connection_name]
      }
    }
    containers {
      image = var.image
      ports {
        container_port = 10000
      }
      volume_mounts {
        name       = "cloudsql"
        mount_path = "/cloudsql"
      }
      liveness_probe {
        http_get { path = "/api/health" }
        period_seconds = 30
      }
      dynamic "env" {
        for_each = {
          PGHOST                        = "/cloudsql/${google_sql_database_instance.ledger.connection_name}"
          PGDATABASE                    = google_sql_database.ledger.name
          PGUSER                        = var.database_user
          SOVEREIGN_LEDGER_BACKEND      = "postgres"
          SOVEREIGN_DISABLE_SCHEDULERS  = "true"
          GOOGLE_CLOUD_USE_ADC          = "true"
          SOVEREIGN_ADMIN_EMAILS        = var.admin_email
        }
        content {
          name  = env.key
          value = env.value
        }
      }
      dynamic "env" {
        for_each = var.runtime_secrets
        content {
          name = env.key
          value_source {
            secret_key_ref {
              secret  = env.value
              version = "latest"
            }
          }
        }
      }
      env {
        name = "PGPASSWORD"
        value_source {
          secret_key_ref {
            secret  = google_secret_manager_secret.database_password.secret_id
            version = "latest"
          }
        }
      }
    }
  }
  depends_on = [google_secret_manager_secret_iam_member.runtime, google_secret_manager_secret_iam_member.database_password, google_project_iam_member.sql, google_sql_user.app, google_secret_manager_secret_version.database_password]
}

output "cloud_sql_instance" { value = google_sql_database_instance.ledger.connection_name }
output "service_url" { value = try(google_cloud_run_v2_service.app[0].uri, null) }
