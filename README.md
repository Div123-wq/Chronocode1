# Chronocode1

## Core MVP implementation

The repository now includes a working Next.js dashboard and a VS Code extension:

```bash
npm install
npm run dev
```

Open `http://localhost:3000`, enter a local Git repository path, and analyze its churn, complexity, and hotspot scores.
From Settings, choose **Open in VS Code** to open the analyzed repository in your installed editor.

To run the VS Code integration:

```bash
npm run extension:install
npm run extension:compile
```

Press `F5` in VS Code with this workspace open, then run **ChronoCode: Analyze Workspace** in the Extension Development Host. ChronoCode findings appear as inline editor annotations, not in the VS Code Problems panel.


ChronoCode Synopsis.pdf
PDF
Explain
I went through your ChronoCode Synopsis (20 pages). I'll explain the entire project in simple language, step by step, so you can understand it properly and confidently explain it to your project guide, during your presentation, and in your viva.

1. What is ChronoCode?
braedonsaunders/codeflow - Outil en ligne
ChronoCode
A Smart Health Monitoring and Analysis System for Software Codebase

Your major project
ChronoCode is a web application that checks the health of a software project.

Imagine you have developed a large website using React, JavaScript, Node.js and a database.

As your project grows:

Some files are modified frequently.

Some files contain complicated code.

Some files depend on many other files.

Changing one file might affect several other parts.

Developers may not know which files need attention first.

ChronoCode solves this problem by analyzing the project and displaying its health through a dashboard.

Think of it like a fitness tracker.

Human health tracker

ChronoCode

Measures heart rate

Measures code complexity

Tracks physical activity

Tracks Git activity

Identifies unusual patterns

Identifies potential code hotspots

Shows health trends

Shows codebase health trends

The important point: ChronoCode does not automatically fix bugs. It helps developers understand which areas of their code deserve investigation.

2. What problem does it solve?
Consider a real example.

Suppose you have developed an e-commerce website.

It contains:

Login page

Registration page

Product page

Cart page

Payment page

Order management

Database

After six months, your project contains hundreds of files.

Now imagine your guide asks:

"Which part of your project is difficult to maintain? Which file changes frequently? If you modify the order module, what other components might be affected?"

Without ChronoCode, you might need to manually inspect Git history, source files and dependencies using different tools.

With ChronoCode, you connect your repository and the system analyzes it.

It displays:

Frequently modified files.

Complex code files.

Potential hotspots.

Relationships between components.

Possible impact of changing a particular file.

In simple words: Instead of manually checking the entire project, ChronoCode gives developers one place to understand their codebase.

3. How does ChronoCode work?
Your synopsis describes six main technical activities, followed by visualization.

ChronoCode workflow
Connect repository

The user connects their local Git repository.

Scan files

The system identifies supported JavaScript and TypeScript files and excludes unnecessary folders such as node_modules.

Analyze Git history

It checks how frequently files have been modified, lines added and deleted, and contributor activity.

Analyze source code

It calculates code complexity, file size, function count and duplication.

Map dependencies

It identifies connections between frontend components, APIs, backend services and database entities.

Calculate hotspots

It combines selected indicators into a configurable attention score.

Display dashboard

It shows charts, heatmaps, hotspot rankings and dependency graphs.

Let's understand each module in detail.

4. Six major modules
Module 1: Git Churn Analyzer
Three Months of AI-assisted Engineering in Numbers
First, understand Git.

Git is a version control system that records changes made to a software project.

For example:

Suppose you have a file called Login.tsx.

Day

Change

Monday

Created login page

Tuesday

Modified validation

Wednesday

Fixed login error

Thursday

Changed UI

Friday

Updated authentication

This file has been modified five times.

ChronoCode analyzes this history.

It calculates:

Commit frequency: How many commits modified the file?

Lines added: How many lines were added?

Lines deleted: How many lines were removed?

Total churn: Total code changes.

Contributors: How many developers modified the file?

Relative churn: How much code changed compared with the file's size?

Why is this useful?

A file that changes frequently may deserve closer inspection. It does not automatically mean that the file contains bugs.

Module 2: Static Code Analysis
Python AST rewriting: compiling without lowering · QSysArch - Quantum Computer System Architecture
This module checks the structure of the source code.

Your synopsis uses something called AST.

AST = Abstract Syntax Tree.

An AST represents source code in a tree-like structure that a program can analyze.

For example:

function calculate(a, b) {
    if (a > b) {
        return a - b;
    } else {
        return a + b;
    }
}

The analyzer parses this code and identifies:

Functions.

Conditions.

Loops.

Nesting.

Decision points.

It calculates:

Metric

Meaning

Cyclomatic complexity

Number of independent execution paths

Lines of code

Number of code lines

Function count

Number of functions

Function length

Number of lines in a function

Nesting depth

How deeply conditions or blocks are nested

Code duplication

Repeated code blocks

Example:

A function with many nested conditions may be more difficult to understand and test than a simple function.

ChronoCode highlights such complexity.

Module 3: Dependency Mapping
🥇The first framework that lets you visualize your React/NodeJS app 🤯 - DEV Community
This is one of the most important features of your project.

First, what is a dependency?

A dependency means one component relies on another component to perform its work.

Consider an e-commerce website.

Frontend Component

OrderForm.tsx

API Endpoint

POST /api/orders

Backend Service

orderService.create()

Database Entity

Order

Now imagine you modify the Order database entity.

You need to know which other components might be affected.

ChronoCode uses dependency mapping to explore these connections.

It stores the relationships in Neo4j, a graph database.

Why is this useful?

It helps developers understand the impact of changing a particular module without manually searching through the entire project.

Module 4: Hotspot Detection
CodeScene · GitHub Marketplace · GitHub
What is a hotspot?

A hotspot is a file or module that has indicators suggesting it deserves additional attention.

For example:

File

Churn

Complexity

Attention

Login.tsx

High

High

High

Home.tsx

Low

Low

Low

Payment.tsx

High

Medium

High

About.tsx

Low

Low

Low

ChronoCode calculates a configurable attention score.

The formula in your synopsis is:

H
(
f
)
=
w
1
C
(
f
)
+
w
2
X
(
f
)
+
w
3
A
(
f
)
H(f)=w 
1
​
 C(f)+w 
2
​
 X(f)+w 
3
​
 A(f)
Where:

H
(
f
)
H(f) = Attention score of a file.

C
(
f
)
C(f) = Normalized churn.

X
(
f
)
X(f) = Normalized complexity.

A
(
f
)
A(f) = Normalized recent activity.

w
1
,
w
2
,
w
3
w 
1
​
 ,w 
2
​
 ,w 
3
​
  = Weights selected by the user.

For example:

Assume:

Churn = 0.8

Complexity = 0.6

Activity = 0.9

Weights = 0.4, 0.4, 0.2

Then:

H
(
f
)
=
0.4
(
0.8
)
+
0.4
(
0.6
)
+
0.2
(
0.9
)
H(f)=0.4(0.8)+0.4(0.6)+0.2(0.9)
H
(
f
)
=
0.74
H(f)=0.74
High attention
According to your proposed example thresholds:

Green: Below 0.40

Yellow: 0.40–0.70

Red: Above 0.70

Therefore, this file receives a red attention level.

Remember: Red does not mean that the file definitely contains a bug. It means the developer should investigate it.

Module 5: VS Code Activity Extension
How to Become a Web Designer: Steps & Tips | Clay
VS Code is a popular code editor.

Your project proposes an optional VS Code extension.

It collects aggregated development activity, such as:

Active editing time per file.

Frequently edited files.

File navigation patterns.

Number of editing sessions.

For example:

A developer spends:

2 hours editing Login.tsx.

30 minutes editing Home.tsx.

3 hours editing Payment.tsx.

ChronoCode can use these aggregated metrics to understand where development activity is concentrated.

Important privacy feature:

It does not record:

Actual source code contents.

Keystrokes.

Passwords or secrets.

The extension works only after the user gives permission. The user can pause it and review, export or delete collected data.

Module 6: Interactive Dashboard
I built a code intelligence engine because nothing else worked for my cross-repo setup - DEV Community
This is where all the analyzed information is presented.

Your dashboard contains:

Project overview – summary of the repository.

Commit activity – changes over time.

Frequently modified files – files with high churn.

Hotspot listing – files ranked by attention score.

Complexity heatmap – visual representation of complex areas.

Dependency graph – relationships between components.

File-level details – metrics and history of a selected file.

The dashboard is developed using Next.js, React and D3.js.

5. System architecture
Your synopsis explains the architecture in five layers (pages 11–12).

Big Data Analytics Reference Architectures - Big Data on Facebook, LinkedIn and Twitter
Layer

Responsibility

1. Data Source

Git repository and VS Code extension

2. Application

Node.js backend, APIs and authentication

3. Analysis

Git analyzer, AST analyzer, dependency extractor and hotspot detection

4. Storage

PostgreSQL and Neo4j

5. Presentation

Next.js, React and D3.js dashboard

Technologies you need to understand
Technology

What it does in your project

Next.js

Builds the web application

React

Creates reusable UI components

TypeScript

Adds types to JavaScript

Node.js

Runs backend logic

PostgreSQL

Stores project metrics and records

Neo4j

Stores dependency relationships

D3.js

Creates interactive visualizations

Git

Provides repository history

AST Parser

Analyzes source-code structure

VS Code API

Builds the activity extension

6. What makes ChronoCode different?
Your guide may ask:

"GitHub already shows commits. SonarQube already checks code quality. Why do we need ChronoCode?"

This is an important question.

Your project does not claim that these existing tools do not exist.

Instead, it combines their different types of insights into one integrated platform.

Existing tools

ChronoCode

GitHub shows repository activity

Combines Git activity with other indicators

ESLint checks code rules

Adds AST-based complexity indicators

Dependency tools show import relationships

Attempts supported cross-layer dependency mapping

Activity trackers show coding time

Integrates optional privacy-conscious activity metrics

Separate reports and interfaces

One integrated dashboard

Your main contribution is integration, cross-layer impact exploration, explainable hotspot scoring and privacy-conscious analysis.

7. Research gap
The research gap is explained on page 4 of your synopsis.

Your research identifies five opportunities:

Combining Git churn, code complexity and recent activity into one configurable attention score.

Mapping frontend components to API endpoints, backend services and database entities.

Integrating IDE activity metrics without collecting source code.

Providing an accessible, self-hostable system.

Explaining why a particular file receives a high attention score.

This is your project's research contribution.

8. Implementation plan
Your synopsis proposes eight phases.

Phase

What you will develop

1

Requirements and research

2

Git repository analyzer

3

PostgreSQL and dashboard

4

Hotspot detection

5

Dependency mapping with Neo4j

6

VS Code extension

7

Dashboard integration and visualizations

8

Testing, evaluation and deployment

Important Your synopsis identifies Phases 1–4 as the core MVP. This means you should first build Git analysis, metrics storage, dashboard and hotspot detection. Dependency mapping comes next, followed by the optional activity extension.

9. How to explain ChronoCode to your project guide
Here is a simple presentation-ready explanation.

Our project title is ChronoCode – A Smart Health Monitoring and Analysis System for Software Codebase.

The main idea of our project is to monitor the health of a software project, similar to how a fitness tracker monitors human health.

As software projects grow, developers face difficulties in identifying frequently modified files, complex code sections and dependencies between different modules.

To solve this problem, we are developing an integrated web-based platform.

First, the user connects a local Git repository. Our system analyzes the Git history to identify frequently modified files, lines added and deleted, and contributor activity.

Next, we perform static code analysis using Abstract Syntax Trees to calculate code complexity, function count, file size and code duplication.

We also implement dependency mapping to identify relationships between frontend components, API endpoints, backend services and database entities.

Based on these indicators, our hotspot detection module calculates an attention score to identify files that may require additional investigation.

Finally, all the results are displayed through an interactive dashboard containing charts, heatmaps, hotspot rankings and dependency graphs.

We also propose an optional VS Code extension that collects aggregated developer activity with user consent, without recording actual source code.

The main contribution of our project is integrating these different software analysis techniques into one explainable and privacy-conscious platform.

10. Important viva questions
Let's check whether you understand the project.

ChronoCode viva practice

5/5 answered
Q1. What is the main purpose of ChronoCode?


To automatically write software code

To monitor and analyze software codebase health

To host websites

To detect internet viruses
Correct

ChronoCode analyzes Git history, code complexity, dependencies and activity to help developers identify areas needing attention.

Q2. What is Git churn?


Number of bugs in a file

Amount of code added, deleted or changed

Number of users visiting a website

Database storage size
Correct

Churn measures code changes over time, including additions and deletions.

Q3. What is AST?


Application Security Testing

Abstract Syntax Tree

Automatic Software Tool

Advanced Storage Technology
Correct

An AST represents source code in a tree structure so the analyzer can examine its elements.

Q4. Why does ChronoCode use Neo4j?


To store images

To create the frontend

To store and query dependency relationships

To manage passwords
Correct

Neo4j is a graph database suitable for representing relationships between components, endpoints, services and entities.

Q5. Does a red hotspot mean that a file definitely contains bugs?


Yes, always

No, it only indicates that the file deserves investigation

It means the file is deleted

It means the file is duplicated
Correct

The synopsis explicitly says attention scores are indicators, not bug predictions or definitive judgments of code quality.

Score: 5/5
My suggestion: Before starting implementation, make sure you understand three concepts particularly well: Git churn analysis, AST-based complexity calculation and dependency mapping. These are the technical foundations of ChronoCode.

Your next step should be to understand exactly how to build each module from scratch, including which files to create, which packages to install and how the frontend and backend communicate.
