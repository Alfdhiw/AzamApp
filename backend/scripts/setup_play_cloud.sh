#!/usr/bin/env bash
# Run in Google Cloud Shell after reviewing docs/PLAY_BILLING_SETUP.md.
# Creates only Azam billing resources. Does not create/download any private key.
set -euo pipefail

project="${1:?Usage: bash setup_play_cloud.sh CALLBACK_PROJECT_ID https://BACKEND [REGION] [VERIFIER_PROJECT_ID]}"
backend="${2:?An HTTPS backend origin is required}"
region="${3:-asia-southeast2}"
verifier_project="${4:-$project}"
backend="${backend%/}"
if [[ ! "$project" =~ ^[a-z][a-z0-9-]{4,28}[a-z0-9]$ || ! "$verifier_project" =~ ^[a-z][a-z0-9-]{4,28}[a-z0-9]$ || ! "$backend" =~ ^https://[a-zA-Z0-9.-]+(:[0-9]+)?$ ]]; then
  printf '%s\n' 'Invalid project ID or HTTPS backend origin.' >&2
  exit 2
fi
command -v gcloud >/dev/null

gcloud services enable androidpublisher.googleapis.com --project="$verifier_project"
gcloud services enable pubsub.googleapis.com cloudscheduler.googleapis.com --project="$project"
if ! gcloud iam service-accounts describe "azam-play-billing@$verifier_project.iam.gserviceaccount.com" --project="$verifier_project" >/dev/null 2>&1; then
  gcloud iam service-accounts create azam-play-billing --display-name='Azam Play Billing' --project="$verifier_project"
fi
for account in azam-play-push azam-play-scheduler; do
  if ! gcloud iam service-accounts describe "$account@$project.iam.gserviceaccount.com" --project="$project" >/dev/null 2>&1; then
    gcloud iam service-accounts create "$account" --display-name="$account" --project="$project"
  fi
done

project_number="$(gcloud projects describe "$project" --format='value(projectNumber)')"
pubsub_agent="service-$project_number@gcp-sa-pubsub.iam.gserviceaccount.com"
gcloud beta services identity create --service=pubsub.googleapis.com --project="$project" >/dev/null
gcloud beta services identity create --service=cloudscheduler.googleapis.com --project="$project" >/dev/null
gcloud iam service-accounts add-iam-policy-binding "azam-play-push@$project.iam.gserviceaccount.com" \
  --member="serviceAccount:$pubsub_agent" --role=roles/iam.serviceAccountTokenCreator --project="$project"

topic="azam-play-rtdn"
if ! gcloud pubsub topics describe "$topic" --project="$project" >/dev/null 2>&1; then
  gcloud pubsub topics create "$topic" --project="$project"
fi
gcloud pubsub topics add-iam-policy-binding "$topic" \
  --member='serviceAccount:google-play-developer-notifications@system.gserviceaccount.com' \
  --role=roles/pubsub.publisher --project="$project"

subscription="azam-play-rtdn-push"
rtdn="$backend/api/billing/google-play/rtdn"
if gcloud pubsub subscriptions describe "$subscription" --project="$project" >/dev/null 2>&1; then
  gcloud pubsub subscriptions modify-push-config "$subscription" --push-endpoint="$rtdn" \
    --push-auth-service-account="azam-play-push@$project.iam.gserviceaccount.com" \
    --push-auth-token-audience="$rtdn" --project="$project"
else
  gcloud pubsub subscriptions create "$subscription" --topic="$topic" --push-endpoint="$rtdn" \
    --push-auth-service-account="azam-play-push@$project.iam.gserviceaccount.com" \
    --push-auth-token-audience="$rtdn" --ack-deadline=60 --expiration-period=never \
    --min-retry-delay=10s --max-retry-delay=600s --project="$project"
fi

job="azam-play-reconcile"
action=create
if gcloud scheduler jobs describe "$job" --location="$region" --project="$project" >/dev/null 2>&1; then
  action=update
fi
gcloud scheduler jobs "$action" http "$job" --location="$region" --schedule='*/15 * * * *' \
  --time-zone=Etc/UTC --uri="$backend/api/billing/reconcile" --http-method=POST \
  --oidc-service-account-email="azam-play-scheduler@$project.iam.gserviceaccount.com" \
  --oidc-token-audience="$backend/api/billing/reconcile" --attempt-deadline=60s \
  --min-backoff=15s --max-backoff=300s --max-retry-attempts=3 --project="$project"

printf '\n%s\n' "RTDN topic for Play Console: projects/$project/topics/$topic" \
  "Invite to Play Console (Azam app only): azam-play-billing@$verifier_project.iam.gserviceaccount.com" \
  'Required Play permissions: View financial data, orders and cancellation survey responses; Manage orders and subscriptions.' \
  'Next: create the verifier JSON key, import it locally, deploy backend variables and send a Play Console test notification.'
