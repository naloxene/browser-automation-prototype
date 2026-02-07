#!/bin/bash
###############################################################################
# GitHub Repository Setup Script
#
# This script creates a GitHub repository and pushes the automation code.
# Requires GitHub authentication (gh CLI or personal access token).
###############################################################################

set -euo pipefail

REPO_NAME="browser-automation-prototype"
GITHUB_USER="p_g1234"  # Update with actual GitHub username

echo "🚀 Setting up GitHub repository..."
echo ""

# Check if gh CLI is authenticated
if ! gh auth status &>/dev/null; then
    echo "⚠️  GitHub CLI not authenticated."
    echo ""
    echo "Please authenticate using one of these methods:"
    echo ""
    echo "1. Interactive login:"
    echo "   gh auth login"
    echo ""
    echo "2. Using a personal access token:"
    echo "   echo 'YOUR_TOKEN' | gh auth login --with-token"
    echo ""
    echo "To create a personal access token:"
    echo "   1. Go to: https://github.com/settings/tokens"
    echo "   2. Click 'Generate new token (classic)'"
    echo "   3. Select scopes: repo, workflow"
    echo "   4. Copy the token and use it above"
    echo ""
    exit 1
fi

# Create the repository on GitHub
echo "📦 Creating repository '$REPO_NAME'..."
gh repo create "$REPO_NAME" --public --description "Practical browser automation system for shopping, booking, forms, and data extraction" --source=. --remote=origin --push

if [ $? -eq 0 ]; then
    echo ""
    echo "✅ Repository created and pushed successfully!"
    echo ""
    echo "🔗 Repository URL:"
    gh repo view --web
else
    echo ""
    echo "❌ Failed to create repository."
    echo ""
    echo "Manual steps:"
    echo "1. Create a new repository on GitHub: https://github.com/new"
    echo "   Name: $REPO_NAME"
    echo "   Description: Practical browser automation system"
    echo "   Public/Private: Your choice"
    echo ""
    echo "2. Add remote and push:"
    echo "   git remote add origin https://github.com/$GITHUB_USER/$REPO_NAME.git"
    echo "   git push -u origin main"
    echo ""
fi
