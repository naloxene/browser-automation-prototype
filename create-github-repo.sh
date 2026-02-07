#!/bin/bash
###############################################################################
# Create GitHub Repository via API
# 
# This script creates the repository using GitHub's API.
# Requires a GitHub personal access token.
###############################################################################

set -euo pipefail

REPO_NAME="browser-automation-prototype"
GITHUB_USER="naloxene"

echo "🔑 GitHub repository creation requires authentication."
echo ""
echo "Please create a personal access token:"
echo "  1. Go to: https://github.com/settings/tokens"
echo "  2. Click 'Generate new token (classic)'"
echo "  3. Give it a name: 'Browser Automation'"
echo "  4. Select scope: 'repo' (full control of private repositories)"
echo "  5. Click 'Generate token' and copy it"
echo ""
echo -n "Enter your GitHub personal access token: "
read -s GITHUB_TOKEN
echo ""

if [ -z "$GITHUB_TOKEN" ]; then
    echo "❌ No token provided. Exiting."
    exit 1
fi

# Create repository using GitHub API
echo "📦 Creating repository '$REPO_NAME'..."
RESPONSE=$(curl -s -X POST \
    -H "Authorization: token $GITHUB_TOKEN" \
    -H "Accept: application/vnd.github.v3+json" \
    https://api.github.com/user/repos \
    -d "{\"name\":\"$REPO_NAME\",\"description\":\"Practical browser automation system for shopping, booking, forms, and data extraction\",\"private\":false}")

# Check if creation was successful
if echo "$RESPONSE" | grep -q '"full_name"'; then
    REPO_URL=$(echo "$RESPONSE" | grep -o '"html_url": "[^"]*' | cut -d'"' -f4)
    echo "✅ Repository created successfully!"
    echo "🔗 URL: $REPO_URL"
    echo ""
    
    # Set remote if not already set
    if git remote get-url origin &>/dev/null; then
        echo "⚠️  Remote 'origin' already exists. Updating..."
        git remote set-url origin "git@github.com:$GITHUB_USER/$REPO_NAME.git"
    else
        git remote add origin "git@github.com:$GITHUB_USER/$REPO_NAME.git"
    fi
    
    # Push to GitHub
    echo "📤 Pushing code to GitHub..."
    if git push -u origin main; then
        echo ""
        echo "🎉 Success! Your code is now on GitHub:"
        echo "   $REPO_URL"
    else
        echo ""
        echo "❌ Push failed. Try manually:"
        echo "   git push -u origin main"
    fi
else
    echo "❌ Failed to create repository."
    echo ""
    echo "Response:"
    echo "$RESPONSE" | grep -o '"message": "[^"]*' | cut -d'"' -f4
    echo ""
    echo "Possible issues:"
    echo "  - Repository name already exists"
    echo "  - Token doesn't have 'repo' scope"
    echo "  - Token is invalid"
    echo ""
    echo "Manual alternative:"
    echo "  1. Create repo manually at: https://github.com/new"
    echo "  2. Then run: git push -u origin main"
fi
